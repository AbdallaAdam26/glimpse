import assert from 'node:assert/strict'

export async function methodChainChecks(t, page, { open, summary, jump, click }) {
  await t.test('Returned method chains cite folded source and follow unsaved edits and undo', async () => {
    const source = ['function render(rows: Row[]) {', '  return rows.filter(valid)', '    .map(format)', '}'].join('\r\n')
    await open(source, 'render.ts', 2)
    const expected = { line: 2, text: 'Calls rows.filter, then calls map on the result and returns it.' }
    assert.deepEqual(await summary(), expected)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
    await click('Source')
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('map')
      view.dispatch({ changes: { from, to: from + 3, insert: 'formatAll' } })
    })
    assert.deepEqual(await summary(), { ...expected, text: expected.text.replace('map', 'formatAll') })
    await click('Undo')
    assert.deepEqual(await summary(), expected)
    await open('const build = client =>\n  client.prepare().finish(config)', 'build.js')
    await jump(1)
    assert.deepEqual(await summary(), {
      line: 2, text: 'Calls client.prepare, then calls finish on the result and returns it.',
    })
  })

  await t.test('Method chains skip optional, computed, indirect, literal and complex expressions', async () => {
    for (const value of [
      'rows?.filter(valid).map(format)', 'rows.filter?.(valid).map(format)',
      'rows.filter(valid)?.map(format)', 'rows.filter(valid).map?.(format)',
      'rows[key](valid).map(format)', 'rows.filter(valid)["map"](format)',
      'rows.filter(x => x.ok).map(format)', 'rows.filter(valid).map(function(x) { return x })',
      'rows.filter(check()).map(format)', 'rows.filter(valid).map(...args)',
      'rows.filter("fixture").map(format)', 'rows.filter(valid).map(`fixture`)',
      'rows.filter(valid).map(format).join()', 'get().filter(valid).map(format)',
      'rows.filter(valid).map(format', 'rows.filter(valid).map(a, b)',
      'rows.filter(valid).' + 'x'.repeat(70) + '()',
    ]) {
      await open('function read() { return ' + value + ' }')
      assert.equal(await summary(), undefined, value)
    }
    for (const source of [
      'function read() { rows.filter(valid).map(format) }',
      'function read() { return\n rows.filter(valid).map(format) }',
      'async function read() { return rows.filter(valid).map(format) }',
      'function read() { return rows.filter(valid).map(format) }\nfunction broken(',
    ]) {
      await open(source)
      assert.equal(await summary(), undefined, source)
    }
  })
}
