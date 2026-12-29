import assert from 'node:assert/strict'
import { rustFallbackChecks } from './rustFallbackChecks.mjs'

export async function rustInsightChecks(t, page, { mount, click }) {
  let id = 6200
  const current = () => page.evaluate(() => contexts.at(-1))
  const mountRust = (text, level = 4) => mount(text, 'src/lib.rs', ++id, false, level, true)
  const open = async text => {
    await mountRust(text)
    await page.waitForFunction(() => !!contexts.at(-1))
    return current()
  }
  const at = line => page.evaluate(n => {
    const pos = view.state.doc.line(n).from
    select([[pos, pos]])
    return contexts.at(-1)
  }, line)
  const omitted = block => {
    assert.ok(block)
    assert.equal(block.summary, undefined)
    assert.equal(block.insights, undefined)
  }

  await rustFallbackChecks(t, page, { mountRust, current, open, omitted, click })

  await t.test('Rust single returns cite the source expression through folds, edits and undo', async () => {
    const source = 'fn count() -> usize {\r\n    current_count()\r\n}'
    await mountRust(source, 2)
    const before = await current()
    assert.deepEqual(before.summary, { line: 2, text: 'Returns the result of current_count.' })
    assert.equal(before.insights, undefined)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    await page.evaluate(() => {
      const row = view.state.doc.line(2)
      view.dispatch({ changes: { from: row.to, insert: ';' } })
    })
    omitted(await current())
    await click('Undo')
    assert.deepEqual((await current()).summary, before.summary)
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
    assert.deepEqual((await open('fn limit() -> usize { 42 }')).summary, { line: 1, text: 'Returns 42.' })
    for (const [body, expected] of [
      ['true', 'Returns true.'], ['return false;', 'Returns false.'],
      ['return flag', 'Returns flag.'], ['return café(flag);', 'Returns the result of café.'],
      ['return\n        ready_now();', 'Returns the result of ready_now.'],
    ]) {
      const block = await open('fn ready(flag: bool) -> bool {\n\n    ' + body + '\n}')
      assert.deepEqual(block.summary, { line: body.includes('\n') ? 4 : 3, text: expected })
      assert.equal(block.insights, undefined)
    }
  })

  await t.test('Rust single returns omit unsafe literals, discarded values and indirect or incomplete expressions', async () => {
    for (const body of [
      'true;', 'ready();', 'return;', 'log(); true', 'let value = ready(); value', 'return true; false',
      'ready!()', 'return ready!();', '|| true', 'return { return false; };', 'return outer(inner());',
      'return (return false);', 'outer(|| true)', 'value.ready()', 'a && b', 'run("fixture")',
      '"fixture"', 'return r#"fixture"#;', "return 'x';", 'return 12345678901234567890;',
      'a'.repeat(57) + '()', '#[cfg(test)] true',
    ]) omitted(await open('fn check() -> bool { ' + body + ' }'))
    await mountRust('fn check() -> bool { return ready( ; }')
    assert.equal(await current(), null)
    await mountRust('fn check() -> bool { true')
    assert.equal(await current(), null)
  })

  await t.test('Rust guard summary and strength point to the condition and skipped call in a folded method', async () => {
    const text = [
      'impl Client {', '    fn get(&self, clé: &str) -> usize {',
      '        if clé.is_empty() { return 0; }', '        let value =', '            fetch(clé);',
      '        value', '    }', '}',
    ].join('\r\n')
    await mountRust(text, 2)
    const block = await at(2)
    assert.deepEqual(block.summary, { line: 3, text: 'Returns early if clé.is_empty().' })
    assert.deepEqual(block.insights, [
      { kind: 'behavior', ...block.summary },
      { kind: 'strength', line: 5, text: 'The early return skips the later call to fetch.' },
    ])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    assert.deepEqual((await at(3)).insights, block.insights)
    assert.equal(await at(8), null)
  })

  await t.test('Rust awaits and propagation use operator lines without assuming independence or a Result type', async () => {
    const block = await open([
      'async fn load() -> Option<u8> {', '    let a = first().await?', '    ;',
      '    let b = second(a).await?;', '    Some(b)', '}',
    ].join('\n'))
    assert.deepEqual(block.summary, { line: 2, text: 'Awaits two operations in sequence.' })
    assert.deepEqual(block.insights, [
      { kind: 'behavior', ...block.summary },
      { kind: 'tradeoff', line: 4, text: 'The second await follows the first, so time spent waiting can add up.' },
      { kind: 'behavior', line: 2, text: 'Uses ? after first().await to propagate an early exit.' },
    ])
    const split = await open('async fn f() {\n    read()\n        .await;\n    write()\n        .await;\n}')
    assert.deepEqual(split.insights.map(item => item.line), [3, 5])
    const single = await open('fn read() -> Option<u8> {\n    let x = lookup()\n        ?;\n    Some(x)\n}')
    assert.deepEqual(single.summary, { line: 3, text: 'Uses ? after lookup() to propagate an early exit.' })
    assert.deepEqual(single.insights, [{ kind: 'behavior', ...single.summary }])
  })

  await t.test('Rust unwrap and expect describe method syntax without predicting a panic or quoting messages', async () => {
    const block = await open('fn f() {\n    let x = self_value\n      .unwrap();\n    x.expect("not evidence");\n}')
    assert.deepEqual(block.summary, { line: 3, text: 'Calls unwrap() on self_value.' })
    assert.deepEqual(block.insights, [
      { kind: 'behavior', ...block.summary },
      { kind: 'behavior', line: 4, text: 'Calls expect on x with a string literal.' },
    ])
    const expect = await open('fn f() {\n   read().expect("not evidence");\n}')
    assert.deepEqual(expect.summary, { line: 2, text: 'Calls expect on read() with a string literal.' })
    assert.deepEqual(expect.insights, [{ kind: 'behavior', ...expect.summary }])
  })

  await t.test('Rust summaries omit indirect, incomplete, conditional and nested lookalikes', async () => {
    for (const body of [
      'let s = "unwrap() .await ?"; /* other().expect("x") */',
      'let f = || bad().unwrap(); let x = async { one().await; two().await; };',
      'fn inner() { bad().unwrap(); } run!(bad().expect("x"));',
      'let f = run!(bad())?; call(|| inner())?;',
      'unwrap(); expect("x"); a.unwrap_or(1, 2); b.unwrap(2); c.expect();',
      'if flag { return 0; } else { return 1; }',
      'if flag { log(); return; } next();',
      'if a { first().await; } else { second().await; }',
      'let f = one().await; log(); two().await;',
      'return first().await; second().await;',
      'first().await; #[cfg(feature = "x")] second().await;',
      'if ok { return; }',
      'if ok { return; } fn inner() { call().unwrap(); }',
      'a.unwrap();' + 'go();'.repeat(33),
      'value.unwrap();' + ' '.repeat(8200),
    ]) omitted(await open('async fn test() { ' + body + ' }'))
    await mountRust('fn bad() { x.unwrap(); let y = ; }')
    assert.equal(await current(), null)
  })

  await t.test('Rust summaries track unsaved edits, undo and switching scopes', async () => {
    const original = 'fn read() -> Option<u8> { data.unwrap(); None }\nfn other() { next(); }'
    const before = await open(original)
    assert.equal(before.summary.line, 1)
    await page.evaluate(() => {
      const from = view.state.doc.line(1).text.indexOf('data')
      view.dispatch({ changes: { from, to: from + 'data.unwrap()'.length, insert: 'lookup()?' } })
    })
    const edited = await current()
    assert.equal(edited.revision, 1)
    assert.equal(edited.summary.text, 'Uses ? after lookup() to propagate an early exit.')
    assert.doesNotMatch(JSON.stringify(edited.insights), /unwrap/)
    omitted(await at(2))
    assert.deepEqual(await at(1), edited)
    await click('Undo')
    assert.deepEqual((await current()).summary, before.summary)
    assert.deepEqual((await current()).insights, before.insights)
  })
}
