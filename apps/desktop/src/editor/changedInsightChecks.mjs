import assert from 'node:assert/strict'

export async function changedInsightChecks(t, page, { open, compare }) {
  await t.test('Since last save compares live Promise insights at their own lines and clears on undo', async () => {
    const saved = 'function load() {\r\n  return Promise.allSettled([first(), second()])\r\n}'
    await open(saved, 'function load')
    const [stale, fresh] = await page.evaluate(saved => {
      jump(undefined, false, { action: 'source', requestId: 101 })
      const from = view.state.doc.toString().indexOf('Settled')
      view.dispatch({ changes: [{ from: view.state.doc.line(1).to, insert: '\n' }, { from, to: from + 7 }] })
      jump(undefined, false, { action: 'summary', requestId: 102 })
      const current = view.state.doc.toString()
      return [compareBlock(saved, current), compareBlock(saved, current, contexts.at(-1))]
    }, saved)
    assert.equal(stale, null)
    assert.deepEqual(fresh.insights, {
      added: [{ kind: 'tradeoff', line: 3, text: 'If any input rejects, the combined promise rejects.' }],
      removed: [
        { kind: 'strength', line: 2, text: 'Fulfilled values and rejection reasons are available together.' },
        { kind: 'tradeoff', line: 2, text: 'Even after a rejection, Promise.allSettled waits for the slowest input to settle.' },
      ],
    })
    assert.ok(fresh.added.some(row => row.kind === 'call' && row.line === 3))
    assert.ok(fresh.removed.some(row => row.kind === 'call' && row.line === 2))
    assert.deepEqual(fresh.summaries, {
      saved: { line: 2, text: 'Returns the result of Promise.allSettled.' },
      current: { line: 3, text: 'Returns the result of Promise.all.' },
    })
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await page.evaluate(() => jump(undefined, false, { action: 'source', requestId: 103 }))
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual(await page.evaluate(saved =>
      compareBlock(saved, view.state.doc.toString(), contexts.at(-1)), saved), { added: [], removed: [] })
  })

  await t.test('Since last save ignores moved claims and uses fresh bindings even with identical JS facts', async () => {
    const text = 'function read(raw) { return JSON.parse(raw) }'
    await open(text, 'read', 'read.js')
    assert.deepEqual(await compare('\n' + text), { added: [], removed: [] })
    assert.deepEqual(await compare('const JSON = custom\n' + text), {
      added: [], removed: [],
      insights: { added: [{ kind: 'tradeoff', text: 'Malformed input can make JSON.parse throw a SyntaxError.', line: 1 }], removed: [] },
    })
  })

  await t.test('Since last save counts repeated claims and suppresses incomplete comparisons', async () => {
    await open('function read() {\n  first()\n\n  second()\n}\nother()', 'read')
    const result = await page.evaluate(() => {
      const block = contexts.at(-1)
      const doc = view.state.doc
      const row = { kind: 'strength', text: 'Observation.', line: 2 }
      const saved = { ...block, insights: [row, { ...row, line: 4 }] }
      const compare = insights => insightChanges(saved, doc, { ...block, insights }, doc)
      return {
        changed: compare([{ ...row, line: 4 }, { ...row, kind: 'tradeoff' }]),
        omitted: [[{ ...row, line: 3 }], [{ ...row, line: 6 }], [{ ...row, text: 'x'.repeat(241) }],
          Array(33).fill(row)].every(rows => compare(rows) === undefined),
      }
    })
    assert.equal(result.omitted, true)
    assert.deepEqual(result.changed, {
      added: [{ kind: 'tradeoff', text: 'Observation.', line: 2 }],
      removed: [{ kind: 'strength', text: 'Observation.', line: 4 }],
    })
  })

  await t.test('Since last save preserves Python strength and Rust trade-off citations across moves', async () => {
    const py = 'def lookup(key):\n    if not key:\n        return None\n    return fetch(key)'
    await open(py, 'lookup', 'read.py')
    assert.deepEqual((await compare('def lookup(key):\n    return fetch(key)')).insights, {
      added: [{ kind: 'strength', line: 3, text: 'The early return skips the fallback call to fetch.' }], removed: [],
    })
    assert.deepEqual(await compare('\n' + py), { added: [], removed: [] })
    const rs = 'async fn load() {\n    first().await;\n    second().await;\n}'
    await open('async fn load() { first().await; }', 'load', 'lib.rs')
    assert.deepEqual((await compare('\n' + rs)).insights, {
      added: [], removed: [{ kind: 'tradeoff', line: 4, text: 'The second await follows the first, so time spent waiting can add up.' }],
    })
  })
}
