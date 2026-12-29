import assert from 'node:assert/strict'

export async function methodChainChecks(t, page, { open, summary, jump, click }) {
  await t.test('Returned method chains cite folded source and follow unsaved edits and undo', async () => {
    const source = ['function render(rows: Row[]) {', '  return rows.filter(valid)', '    .map(format)', '}'].join('\r\n')
    await open(source, 'render.ts', 2)
    const expected = { line: 2, text: 'Calls rows.filter with valid, then returns the result of map with format.' }
    assert.deepEqual(await summary(), expected)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
    await click('Source')
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('map')
      view.dispatch({ changes: { from, to: from + 3, insert: 'formatAll' } })
    })
    assert.deepEqual(await summary(), {
      line: 2, text: 'Calls rows.filter, then calls formatAll on the result and returns it.',
    })
    await click('Undo')
    assert.deepEqual(await summary(), expected)
    await open('const build = client =>\n  client.prepare().finish(config)', 'build.js')
    await jump(1)
    assert.deepEqual(await summary(), {
      line: 2, text: 'Calls client.prepare, then calls finish on the result and returns it.',
    })
  })

  await t.test('Filter and map summaries cite the return and verify a single property projection', async () => {
    const text = 'Calls items.filter with active, then returns the result of map with a callback that reads item.id.'
    await open('function ids(items: Item[]) {\n  return items.filter(active)\n    .map(item => item.id)\n}', 'ids.ts', 2)
    assert.deepEqual(await summary(), { line: 2, text })
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('item.id')
      view.dispatch({ changes: { from, to: from + 4, insert: 'other' } })
    })
    assert.equal(await summary(), undefined)
    await click('Undo')
    assert.deepEqual(await summary(), { line: 2, text })
    await open('const ids = items =>\n  items.filter(active).map((item) => item.id)', 'ids.js')
    assert.deepEqual(await summary(), { line: 2, text })
    await open('const run = items => items.filter(predicate).map(transform)', 'run.js')
    assert.deepEqual(await summary(), {
      line: 1, text: 'Calls items.filter with predicate, then returns the result of map with transform.',
    })
  })

  await t.test('Property projection skips indirect, async, nested and mismatched callbacks', async () => {
    const chain = 'items.filter(active).map(x => x.id)'
    for (const expression of [
      ...['x => other.id', 'x => x?.id', 'x => x[key]', 'x => x.id.name', 'x => x.id()', 'x => x',
        'x => { return x.id }', 'x => y => y.id', 'async x => x.id', '(x, y) => x.id', '(x = load()) => x.id',
        '({ x }) => x.id', 'x => x.id++', 'x => x.id, other', 'x => x.', 'x => x.' + 'a'.repeat(48)]
        .map(callback => chain.replace('x => x.id', callback)),
      chain.replace('filter', 'find'), chain.replace('map', 'each'), chain.replace('active', ''),
      chain.replace('active', 'x => x.ok'), chain.replace('active', 'check()'), chain.replace('.map', '?.map'),
      chain + '.join()', 'other(' + chain + ')', 'items.map(x => x.id)', chain.replace('x.id', 'x["id"]'),
    ]) {
      await open('function ids(items) { return ' + expression + ' }')
      assert.equal(await summary(), undefined, expression)
    }
    for (const code of ['async function ids(items) { return ' + chain + ' }',
      'function ids(items) { log(); return ' + chain + ' }', 'const ids = items => ' + chain + '\nfunction broken(']) {
      await open(code)
      assert.equal(await summary(), undefined, code)
    }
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
