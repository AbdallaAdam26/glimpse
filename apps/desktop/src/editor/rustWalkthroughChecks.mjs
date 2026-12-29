import assert from 'node:assert/strict'

export async function rustWalkthroughChecks(t, page, open) {
  const steps = () => page.evaluate(() => blockWalkthrough('sample.rs', sourceState()[0], contexts.at(-1)))

  await t.test('Rust folded method links ? and guarded, plain and wildcard arms to exact operator lines', async () => {
    await open(['impl Box {', '  fn read(&self) -> Option<u8> {', '    let clé = lookup()', '      ?;',
      '    match clé {', '      1 if ready', '        => first()?,', '      2 => 3,', '      _ => 0,',
      '    }', '  }', '}'].join('\r\n'), 'sample.rs', 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await steps(), [
      { line: 3, excerpt: 'let clé = lookup()', description: 'Call to lookup' },
      { line: 4, excerpt: '?;', description: 'Possible early exit via ?' },
      { line: 7, excerpt: '=> first()?,', description: 'Guarded match arm · Possible early exit via ? · Call to first' },
      { line: 8, excerpt: '2 => 3,', description: 'Match arm' },
      { line: 9, excerpt: '_ => 0,', description: 'Wildcard match arm' },
    ])
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).facts.map(f => f.kind)), ['call', 'call'])
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Rust loop headers cite folded keyword lines alongside match and propagation', async () => {
    const source = ['impl Reader {', '  fn read(&self) {', "    'outer:", '    for row in rows {',
      '      while let Some(item) = next()? {', '        match item {', "          _ => loop { break 'outer; },",
      '        }', '      }', '    }', '  }', '}'].join('\r\n')
    await open(source, 'sample.rs', 2)
    assert.deepEqual(await steps(), [
      { line: 4, excerpt: 'for row in rows {', description: 'For loop' },
      { line: 5, excerpt: 'while let Some(item) = next()? {', description: 'While loop · Possible early exit via ? · Call to next' },
      { line: 7, excerpt: "_ => loop { break 'outer; },", description: 'Wildcard match arm · Loop' },
    ])
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).facts), [{ kind: 'call', label: 'next', line: 5 }])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
  })

  await t.test('Rust loop steps skip text, macros and nested scopes and refresh after edits', async () => {
    await open(['fn read() {', '  // for x in rows {}', '  let text = r#"while ready { loop {} }"#;',
      '  mark!(loop {});', '  let inner = || while ready {};', '  fn helper() { for x in rows {} }',
      '  let future = async { loop {} };', '  loop { break; }', '  while ready {}', '}'].join('\n'), 'sample.rs')
    const headers = async () => (await steps()).map(step => [step.line, step.description])
    assert.deepEqual(await headers(), [[8, 'Loop'], [9, 'While loop']])
    assert.deepEqual(await page.evaluate(() => {
      const old = contexts.at(-1)
      const { from, to } = view.state.doc.line(9)
      view.dispatch({ changes: { from, to, insert: '  for x in xs {}' } })
      return blockWalkthrough('sample.rs', sourceState()[0], old)
    }), [])
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.deepEqual(await headers(), [[8, 'Loop'], [9, 'For loop']])
  })

  await t.test('Rust loop-only walkthroughs respect the step cap and reject partial contexts', async () => {
    const source = 'fn read() {\n' + '  loop { break; }\n'.repeat(36)
    await open(source + '}', 'sample.rs')
    assert.deepEqual((await steps()).map(s => s.line), Array.from({ length: 12 }, (_, i) => i + 2))
    await open(source + '  work();\n'.repeat(33) + '}', 'sample.rs')
    assert.equal(await page.evaluate(() => contexts.at(-1).partial), true)
    assert.deepEqual(await steps(), [])
  })

  await t.test('Rust excludes nested scopes, comments, string tokens and macros from walkthrough observations', async () => {
    await open(['fn read() {', '  let v = x?;', '  let text = r#"match x { _ => hidden()? }"#;',
      '  // match x { _ => hidden()? }', '  let f = || match y { _ => hidden()? };',
      '  let future = async { hidden()? };', '  fn inner() { match x { _ => hidden()? } }',
      '  mark!(match y { _ => hidden()? });', '  let m = mark!()?;', '  let w = y?;', '}'].join('\n'), 'sample.rs')
    assert.deepEqual(await steps(), [
      { line: 2, excerpt: 'let v = x?;', description: 'Possible early exit via ?' },
      { line: 10, excerpt: 'let w = y?;', description: 'Possible early exit via ?' },
    ])
  })

  await t.test('Rust walkthrough rejects stale, incomplete and malformed arm edits', async () => {
    const text = 'fn read() {\n  match x {\n    1 => a?,\n    _ => b,\n  }\n}'
    await open(text, 'sample.rs')
    assert.deepEqual((await steps()).map(s => s.description), ['Match arm · Possible early exit via ?', 'Wildcard match arm'])
    const edit = insert => page.evaluate(insert => {
      const old = contexts.at(-1)
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 } })
      return blockWalkthrough('sample.rs', sourceState()[0], old)
    }, insert)
    assert.deepEqual(await edit(text.replace('a?', 'aa')), [])
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.deepEqual((await steps()).map(s => s.description), ['Match arm', 'Wildcard match arm'])
    assert.deepEqual(await edit(text.replace('a?', '')), [])
    assert.equal(await page.evaluate(() => contexts.at(-1)), null)
    assert.deepEqual(await steps(), [])
  })

  await t.test('Rust bounds arm-only walkthroughs and omits partial evidence', async () => {
    const arms = Array.from({ length: 15 }, (_, i) => '    ' + i + ' => ' + i + ',')
    await open(['fn read() {', '  match x {', ...arms, '    _ => 42,', '  }', '}'].join('\n'), 'sample.rs')
    assert.deepEqual((await steps()).map(s => s.line), Array.from({ length: 12 }, (_, i) => i + 3))
    await open('fn read() {\n  let v = x?;\n' + '  work();\n'.repeat(33) + '}', 'sample.rs')
    assert.equal(await page.evaluate(() => contexts.at(-1).partial), true)
    assert.deepEqual(await steps(), [])
  })
}
