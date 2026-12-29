import assert from 'node:assert/strict'
import { rustMatchChecks } from './rustMatchChecks.mjs'

export async function rustFlowChecks(t, page, { mount, click }) {
  let id = 8500
  const current = () => page.evaluate(() => contexts.at(-1))
  const open = async (body, prefix = 'fn pick()') => {
    await mount(prefix + ' { ' + body + ' }', 'lib.rs', ++id, false, 4, true)
    await page.waitForFunction(() => !!contexts.at(-1))
    return current()
  }
  const result = (label, line) => ({ kind: 'return', label, line })
  await rustMatchChecks(t, page, { open, current, mount, click })

  await t.test('Rust Flow preserves exact conditions and tail expression in a folded Unicode impl method', async () => {
    const text = [
      'impl Café {', '    #[inline]', '    fn lire(&self, clé: &str) -> Option<u8> {',
      '        if !self.valide(clé) {', '            return None;', '        }',
      '        if clé == "🌿" { return Some(2) }', '        Some(self.valeur)', '    }', '}',
    ].join('\r\n').replace('None;\r\n', 'None;\r')
    await mount(text, 'lib.rs', ++id, false, 2, true)
    await page.evaluate(() => jump({ line: 3, requestId: 1 }))
    await page.waitForFunction(() => contexts.at(-1)?.name === 'lire')
    assert.ok(await page.evaluate(() => foldCount() > 0))
    const expected = {
      guards: [
        { condition: '!self.valide(clé)', line: 4, exit: result('return None;', 5) },
        { condition: 'clé == "🌿"', line: 7, exit: result('return Some(2)', 7) },
      ],
      fallback: result('Some(self.valeur)', 8),
    }
    assert.deepEqual((await current()).branchFlow, expected)
    await click('Source')
    assert.deepEqual((await current()).branchFlow, expected)
    await page.evaluate(() => jump({ line: 10, requestId: 2 }))
    assert.equal(await current(), null)
  })

  await t.test('Rust Flow keeps four ordered guards, explicit return syntax and bare exits', async () => {
    const block = await open('if x < 0 { return -1; } if (x == 0) { return 0; }\n' +
      'if x == 1 { return 1; } if x > 2 { return 3; }\nreturn x + 1;', 'fn pick(x: i32) -> i32')
    assert.deepEqual(block.branchFlow, {
      guards: [
        { condition: 'x < 0', line: 1, exit: result('return -1;', 1) },
        { condition: '(x == 0)', line: 1, exit: result('return 0;', 1) },
        { condition: 'x == 1', line: 2, exit: result('return 1;', 2) },
        { condition: 'x > 2', line: 2, exit: result('return 3;', 2) },
      ], fallback: result('return x + 1;', 3),
    })
    const unit = await open('if done() { return; } finish()')
    assert.deepEqual(unit.branchFlow, {
      guards: [{ condition: 'done()', line: 1, exit: result('return;', 1) }],
      fallback: result('finish()', 1),
    })
  })

  await t.test('Rust Flow rejects hidden exits, ambiguous statements, nested scopes and complexity limits', async () => {
    for (const body of [
      'if a { return 1; }', 'return 1;', 'if a { return 1; } done();',
      'if a { return 1; } else { return 2; } 3', 'if let Some(x) = x { return x; } 0',
      'if a { run(); return 1; } 2', 'if a { if b { return 1; } } 2',
      'if a { return 1; } if b { 2 } else { 3 }', 'if a { return 1; } match x { _ => 2 }',
      'if a { return 1; } loop { break 2; }', 'if a { return 1; } { return 2; }',
      'if a { return 1; } return (return 2);', 'if a { return 1; } call(|| 2)',
      'if a { return 1; } call(b?)', 'if ready()? { return 1; } 2', 'if a { return get()?; } 2',
      'if a { return 1; } todo!()', 'if check!() { return 1; } 2', 'if a { return m!(); } 2',
      'if a { return 1; } #[cfg(test)] 2', 'if a { return 1; } x = 2',
      'let x = 1; if a { return x; } 2', 'if a { return 1; } fn nested() {} 2',
      'if a { return 1; }'.repeat(5) + '2', 'if a { return 1; } ' + ' '.repeat(4100) + '2',
      'if a { return 1; } ' + 'x'.repeat(101), 'if a { return 1; } ' + 'x + '.repeat(20) + 'x',
      'if a { return 1; } foo(\nx)', 'if a { return 1; } a < b < c',
    ]) assert.equal((await open(body)).branchFlow, undefined, body.slice(0, 80))
    const awaited = await open('if ready() { return 1; } fetch().await', 'async fn pick()')
    assert.equal(awaited.branchFlow, undefined)
    const literal = await open('if s == "?" { return "if"; } /* return hidden()?; */ "!"')
    assert.deepEqual(literal.branchFlow, {
      guards: [{ condition: 's == "?"', line: 1, exit: result('return "if";', 1) }],
      fallback: result('"!"', 1),
    })
    const partial = await open('if a { return 1; } 2', 'fn pick(' + ' '.repeat(330) + ')')
    assert.equal(partial.partial, true)
    assert.equal(partial.branchFlow, undefined)
  })

  await t.test('Rust Flow invalidates on propagation and malformed edits, then returns on undo', async () => {
    const initial = await open('if ready() { return 1; } value()')
    assert.ok(initial.branchFlow)
    const edit = insert => page.evaluate(insert => {
      const from = view.state.doc.toString().indexOf('value()')
      view.dispatch({ changes: { from, to: from + 7, insert } })
      return contexts.at(-1)
    }, insert)
    const changed = await edit('value()?')
    assert.equal(changed.revision, 1)
    assert.equal(changed.branchFlow, undefined)
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, initial.branchFlow)
    assert.equal(await edit('value('), null)
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, initial.branchFlow)
    assert.deepEqual((await edit('updated()')).branchFlow.fallback, result('updated()', 1))
  })
}
