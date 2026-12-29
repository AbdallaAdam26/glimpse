import assert from 'node:assert/strict'

export async function digestInsightChecks(t, page, { open, key }) {
  const parse = 'Malformed input can make JSON.parse throw a SyntaxError.'

  await t.test('Digest and Context share the folded switch default return and its exact citation', async () => {
    const rows = ['function lookup(key) {', '  switch (key) {', '    case "a": return first;',
      '    case "b": return second;', '    default:', '      return null;', '  }', '}']
    const digest = await open(rows.join('\r\n'), 'lookup.js', 2)
    const summary = 'Compares key with 2 literals and returns null if none match.'
    const insights = [
      { kind: 'strength', line: 6, text: 'A single return handles all unmatched values.' },
      { kind: 'tradeoff', line: 6, text: 'New values take the same fallback until given their own case.' },
    ]
    const block = await page.evaluate(() => contexts.at(-1))
    assert.deepEqual(block.summary, { text: summary, line: 2 })
    assert.deepEqual(block.insights, insights)
    const offset = rows.join('\n').indexOf('return null')
    assert.deepEqual(digest.items[0], { name: 'lookup', line: 1, offset: 0, summary,
      insights: insights.map(item => ({ ...item, offset })) })
  })

  await t.test('Digest copies folded TS claims verbatim with separate guard and call offsets', async () => {
    const rows = ['function read(raw: string) {', '  if (!raw) return null', '\treturn JSON.parse(raw)', '}']
    const text = rows.join('\n')
    const digest = await open(rows.join('\r\n'), 'read.ts', 2)
    const expected = [
      { kind: 'strength', line: 2, offset: text.indexOf('if'), text: 'The early return skips the call to JSON.parse.' },
      { kind: 'tradeoff', line: 3, offset: text.indexOf('return JSON'), text: parse },
    ]
    assert.deepEqual(digest.items[0].insights, expected)
    assert.equal(digest.partial, false)
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).insights.filter(i => i.kind !== 'behavior')),
      expected.map(({ offset, ...claim }) => claim))
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Digest separates same-line JS observations and drops stale findings on edit and undo', async () => {
    const first = 'function first(x) { return JSON.parse(x) }'
    const second = 'function second(x) { return JSON.parse(x) }'
    const text = first + ' /*🌿*/ ' + second
    const before = await open(text, 'same.js')
    const offset = text.indexOf(second)
    assert.deepEqual(before.items.map(i => i.insights), [0, offset].map(offset =>
      [{ kind: 'tradeoff', line: 1, offset, text: parse }]))
    await page.evaluate(offset => {
      jump({ line: 1, offset, requestId: 41401 })
      const from = view.state.doc.toString().lastIndexOf('JSON')
      view.dispatch({ changes: { from, to: from + 4, insert: 'data' } })
    }, offset)
    await page.waitForFunction(() => digests.at(-1)?.items[1]?.summary?.includes('data.parse'))
    const after = await page.evaluate(() => digests.at(-1))
    assert.deepEqual(after.items[0], before.items[0])
    assert.equal(after.items[1].insights, undefined)
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => digests.at(-1)?.items[1]?.insights)
    assert.deepEqual(await page.evaluate(() => digests.at(-1)), before)
  })

  await t.test('Digest includes Python and Rust citations even without a summary', async () => {
    const python = ['@trace', 'def lookup(clé):', '    if not clé:', '        return None', '    return fetch(clé)'].join('\n')
    const py = await open(python, 'lookup.py', 2)
    assert.deepEqual(py.items[0].insights, [{ kind: 'strength', line: 4, offset: python.indexOf('return None'),
      text: 'The early return skips the fallback call to fetch.' }])
    const rust = ['async fn load() {', '    first().await;', '    second()', '        .await;', '}'].join('\n')
    const rs = await open(rust, 'lib.rs', 2)
    assert.deepEqual(rs.items[0].insights, [{ kind: 'tradeoff', line: 4, offset: rust.lastIndexOf('.await'),
      text: 'The second await follows the first, so time spent waiting can add up.' }])
    const js = await open('function decode(x) { log(x); return JSON.parse(x) }')
    assert.equal(js.items[0].summary, undefined)
    assert.deepEqual(js.items[0].insights, [{ kind: 'tradeoff', line: 1, offset: 0, text: parse }])
  })

  await t.test('Digest filters duplicate, blank, invalid, oversized and incomplete citations without rewriting text', async () => {
    await open('function read(x) {\n\n  return JSON.parse(x)\n}\nother()')
    const result = await page.evaluate(() => {
      const block = contexts.at(-1)
      const claim = block.insights.find(item => item.kind === 'tradeoff')
      const extract = (insights, extra) => digestInsights(view.state.doc, { ...block, ...extra, insights }, 0)
      const invalid = [2, 0, 3.5, 5, 99].map(line => ({ ...claim, line }))
      const unsafe = [' ', 'x'.repeat(241), 'first\nsecond', 'x\u202ey'].map(text => ({ ...claim, text }))
      return [
        extract([claim, claim]), extract([...invalid, ...unsafe]), extract([claim], { partial: true }),
        extract([claim], { rangesPartial: true }), extract([claim], { sourceRanges: [] }),
        extract(Array.from({ length: 5 }, (_, i) => ({ ...claim, text: 'fixture ' + i }))),
      ]
    })
    assert.deepEqual(result[0], { partial: false, insights: [
      { kind: 'tradeoff', line: 3, text: parse, offset: 'function read(x) {\n\n  '.length },
    ] })
    for (const group of result.slice(1, 5)) assert.deepEqual(group, { partial: true, insights: [] })
    assert.equal(result[5].insights.length, 4)
    assert.ok(result[5].partial)
  })
}
