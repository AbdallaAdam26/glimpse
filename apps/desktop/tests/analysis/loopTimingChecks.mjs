import assert from 'node:assert/strict'

export async function loopTimingChecks(t, page, { open, click }) {
  const current = () => page.evaluate(() => contexts.at(-1))
  const strength = 'The loop waits before starting another iteration, so these awaits do not overlap.'
  const tradeoff = 'Wait times can add up across iterations.'
  for (const [path, rows, line] of [
    ['run.py', ['async def run(items):', '    """🌱"""', '    for item in items:', '        await work(item)'], 4],
    ['run.rs', ['async fn run(items: Items) {', '    for item in items {', '        work(item)', '            .await;', '    }', '}'], 4],
  ]) {
    await t.test(path + ' loop timing cites the await and invalidates through edits and undo', async () => {
      await open(rows.join('\r\n'), path)
      const claims = [
        { kind: 'behavior', line, text: 'Awaits work(item) in the for loop.' },
        { kind: 'strength', line, text: strength },
        { kind: 'tradeoff', line, text: tradeoff },
      ]
      const block = await current()
      assert.deepEqual(block.insights, claims)
      assert.equal(block.facts.find(f => f.kind === 'await').line, line)
      await page.evaluate(() => {
        const from = view.state.doc.toString().indexOf('work(item)') + 5
        jump({ line: view.state.doc.lineAt(from).number, requestId: 41602 })
        view.dispatch({ changes: { from, to: from + 4, insert: 'elsewhere' } })
      })
      await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
      assert.equal((await current()).insights, undefined)
      await click('Undo')
      await page.waitForFunction(() => contexts.at(-1)?.revision === 2)
      assert.deepEqual((await current()).insights, claims)
    })
  }

  await t.test('Loop timing preserves Rust propagation evidence and its summary', async () => {
    await open('async fn run(items: Items) {\n  for item in items { work(item).await; }\n  finish()?;\n}', 'run.rs')
    const block = await current()
    assert.deepEqual(block.summary, { line: 3, text: 'Uses ? after finish() to propagate an early exit.' })
    assert.deepEqual(block.insights.filter(i => i.kind === 'strength'), [{ kind: 'strength', line: 2, text: strength }])
    assert.ok(block.insights.some(i => i.text === block.summary.text))
  })

  await t.test('Loop timing skips indirect, nested, malformed, partial and stub evidence', async () => {
    const py = 'async def run(items):\n    '
    const rs = body => 'async fn run(items: Items) { ' + body + ' }'
    const python = 'for x in items: await work(x)'
    const rust = 'for x in items { work(x).await; }'
    for (const [path, sources] of [
      ['run.pyi', [py + python]],
      ['run.py', ['async ' + python, 'if ok:\n        ' + python, 'async def inner():\n        ' + python,
        'for x in items: await work(x)\n    else: pass', 'for x, y in items: await work(x)',
        'for x in items: await x(x)', 'for x in items: await work(*x)', 'for x in load(): await work(x)',
        'for x in items:' + ' '.repeat(512) + 'await work(x)',
        ...['api.work(x)', 'work(other)', 'work(x, y)', 'work(load(x))', 'work(x); log()', 'work(']
          .map(call => 'for x in items: await ' + call),
        'for x in items:\n        if ok: await work(x)', python + '\n    log()'.repeat(33),
      ].map(body => py + body)],
      ['run.rs', ['if ok { ' + rust + ' }', 'async fn inner() { ' + rust + ' }', 'let f = async { ' + rust + ' };',
        'for (x,y) in items { work(x).await; }', 'for x in load() { work(x).await; }',
        'for x in items {' + ' '.repeat(512) + 'work(x).await; }', rust + ' log();'.repeat(33),
        ...['x(x).await;', 'work(x).await?;', 'work(x).await; log();', 'api.work(x).await;', 'work(other).await;',
          'work(load(x)).await;', 'work(x,y).await;', 'if ok { work(x).await; }', 'work!(x).await;', 'work(']
          .map(body => 'for x in items { ' + body + ' }'),
      ].map(rs)],
    ]) {
      for (const source of sources) {
        await open(source, path)
        const claims = (await current())?.insights ?? []
        assert.ok(!claims.some(c => c.text === strength || c.text === tradeoff || c.text.includes('in the for loop')), source)
      }
    }
  })
}
