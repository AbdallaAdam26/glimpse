import assert from 'node:assert/strict'

export async function defaultSummaryChecks(t, page, { open, current, click }) {
  await t.test('Default summaries and evidence follow the folded operator through unsaved edits and undo', async () => {
    const source = ['function pick(value: unknown, fallback: unknown) {', '  return (value',
      '    ?? fallback)', '}'].join('\r\n')
    await open(source, 'pick.ts', 2)
    const before = await current()
    assert.deepEqual(before.summary, { line: 3, text: 'Returns fallback if value is null or undefined, otherwise value.' })
    assert.deepEqual(before.insights, [{ line: 3, kind: 'strength', text: 'The ?? operator keeps 0 and false.' }])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => blockWalkthrough('pick.ts', sourceState()[0], contexts.at(-1))), [
      { line: 2, excerpt: 'return (value', description: 'Return' },
      { line: 3, excerpt: '?? fallback)', description: '?? falls back only for null or undefined' },
    ])
    await click('Source')
    await page.evaluate(() => {
      const from = view.state.doc.line(3).from + 4
      view.dispatch({ changes: { from, to: from + 2, insert: '||' } })
    })
    const after = await current()
    assert.deepEqual(after.summary, { line: 3, text: 'Returns fallback if value is falsy, otherwise value.' })
    assert.deepEqual(after.insights, [{ line: 3, kind: 'tradeoff', text: 'With ||, both 0 and false trigger the fallback.' }])
    await click('Undo')
    assert.deepEqual((await current()).summary, before.summary)
    assert.deepEqual((await current()).insights, before.insights)
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
  })

  await t.test('Default summaries use actual names on concise arrows and ordinary returns', async () => {
    for (const [path, source, condition, kind] of [
      ['pick.js', 'const pick = (input, backup) => input || backup', 'falsy', 'tradeoff'],
      ['pick.tsx', 'const pick = (input: T, backup: T) => (input ?? backup)', 'null or undefined', 'strength'],
      ['pick.jsx', 'function pick(input, backup) { return input ?? backup }', 'null or undefined', 'strength'],
    ]) {
      await open(source, path)
      const block = await current()
      assert.deepEqual(block.summary, { line: 1, text: 'Returns backup if input is ' + condition + ', otherwise input.' })
      assert.deepEqual(block.insights.map(row => [row.kind, row.line]), [[kind, 1]])
    }
  })

  await t.test('Default summaries omit literals, effects, nested defaults and incomplete or oversized inputs', async () => {
    for (const expression of [
      'value ?? "fixture"', "'fixture' || backup", 'value || `fixture`', 'value ?? get()', 'read() || backup',
      'value || (backup = next)', 'value ?? other ?? backup', 'value || (other && backup)', 'value ?? (a || b)',
      '!(value || backup)', '(value ?? get()) + 1', 'value && (other || backup)',
      'obj.value || backup', 'value ?? obj[key]', 'value /* || */ ?? backup', 'value ?? value',
      'value ?? ' + 'x'.repeat(49), 'value ||', 'value ?? (() => next())',
    ]) {
      await open('const pick = value => ' + expression, 'pick.js')
      const block = await current()
      assert.equal(block?.summary, undefined, expression)
      assert.equal(block?.insights, undefined, expression)
    }
    await open('function pick(value) { return value && other }')
    assert.equal((await current()).summary.text, 'Returns value && other.')
    await open('function pick(value) { const result = value ?? other; return result }')
    assert.equal((await current()).summary.text, 'Returns value ?? other.')
    assert.deepEqual((await current()).insights, [{ kind: 'behavior', line: 1, text: 'Returns result.' }])
    await open('function pick(value) { log(); return value || other }')
    assert.equal((await current()).summary, undefined)
    await open('function pick(value) { return value ?? other }\nfunction broken(')
    assert.equal((await current())?.summary, undefined)
  })
}
