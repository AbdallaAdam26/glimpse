import assert from 'node:assert/strict'

export async function conditionalSummaryChecks(t, page, { open, summary, jump, click }) {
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
    await click('Undo')
    assert.deepEqual(await summary(), initial)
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
    }
  })
}
