import assert from 'node:assert/strict'

export async function pythonMethodChainChecks(t, page, { open, current, click }) {
  await t.test('Python returned chains cite the folded return and follow edits and undo', async () => {
    const source = ['def render(rows):', '    """🌿"""', '    # Other calls are not evidence.',
      '    return rows.filter(valid).map(format)'].join('\r\n')
    await open(source, 'render.py', 2)
    const expected = { line: 4, text: 'Calls rows.filter, then calls map on the result and returns it.' }
    assert.deepEqual((await current()).summary, expected)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
    await click('Source')
    await page.evaluate(() => {
      const doc = view.state.doc
      const from = doc.toString().indexOf('map(')
      view.dispatch({ changes: [
        { from: doc.line(4).from, insert: '\n' },
        { from, to: from + 3, insert: 'build' },
      ] })
    })
    assert.deepEqual((await current()).summary, {
      line: 5, text: 'Calls rows.filter, then calls build on the result and returns it.',
    })
    await click('Undo')
    assert.deepEqual((await current()).summary, expected)
    await open('def prepare(client): return client.start().finish()')
    assert.deepEqual((await current()).summary, {
      line: 1, text: 'Calls client.start, then calls finish on the result and returns it.',
    })
  })

  await t.test('Python chains exclude dynamic, complex, async, stub and incomplete returns', async () => {
    const chain = 'rows.filter(valid).map(format)'
    const simple = 'def render(rows): return ' + chain
    for (const source of [
      ...['rows[key](valid).map(format)', 'rows.filter(valid)[key](format)', 'get().filter(valid).map(format)',
        'rows.filter(lambda x: x).map(format)', 'rows.filter(check()).map(format)',
        'rows.filter("fixture").map(format)', 'rows.filter(valid).map(None)', 'rows.filter(valid).map(1)',
        'rows.filter(valid).map(*args)', 'rows.filter(valid).map(key=format)', 'rows.filter(valid).map(a, b)',
        'rows.filter(valid).map(x for x in xs)', 'rows.class().finish()', 'rows.start().if()',
        'rows.filter(valid).map(format', chain + '.finish()', chain + ',', 'rows.' + 'x'.repeat(65) + '().finish()',
      ].map(value => 'def render(rows): return ' + value),
      'async ' + simple, 'async def render(rows): return await ' + chain,
      'def render(rows): ' + chain, 'def render(rows):\n    log()\n    return ' + chain,
      simple + '\ndef broken(', 'def render(rows):\n    ' + ' '.repeat(4096) + 'return ' + chain,
    ]) {
      await open(source)
      assert.equal((await current())?.summary, undefined, source.slice(0, 100))
    }
    await open(simple, 'render.pyi')
    assert.equal((await current())?.summary, undefined)
  })
}
