import assert from 'node:assert/strict'

export async function pythonAwaitChecks(t, page, mount, click) {
  let id = 13200
  const helpers = ['async def first(): return 1', 'async def second(x): return x']
  const pair = ['x = await first()', 'return await second(x)']
  const current = () => page.evaluate(() => contexts.at(-1))
  async function open(lines, targets = helpers, path = 'tasks.py', level = 4) {
    const source = ['async def run():', ...lines.map(s => '    ' + s), ...targets].join('\r\n')
    await mount(source, path, ++id, false, level, true)
    await page.waitForFunction(() => contexts.at(-1)?.name === 'run')
    return current()
  }
  function sequence(block, first, second) {
    assert.deepEqual(block.summary, { text: 'Awaits two operations in sequence.', line: first })
    assert.deepEqual(block.insights, [
      { kind: 'behavior', ...block.summary },
      { kind: 'tradeoff', text: 'The second await follows the first, so time spent waiting can add up.', line: second },
    ])
  }
  function omitted(block, label) {
    assert.equal(block.insights, undefined, label)
    assert.equal(block.summary, undefined, label)
  }

  await t.test('Python direct awaits link exact operator lines through assignments, returns, docs and folds', async () => {
    sequence(await open(pair), 2, 3)
    sequence(await open(['await first()', 'await second(1)']), 2, 3)
    sequence(await open(['x = await first()', 'y = await second(x)', 'return y']), 2, 3)
    const folded = await open([
      '"""🌿 await unrelated()."""', 'x = (', '    await first()', ')', '# comment',
      'return (', '    await second(', '        x', '    )', ')',
    ], helpers, 'tasks.py', 2)
    sequence(folded, 4, 8)
    assert.deepEqual(folded.facts.filter(f => f.kind === 'await').map(f => f.line), [4, 8])
    assert.equal(folded.documentation, '🌿 await unrelated().')
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Python await evidence disappears on unsaved binding edits and returns on undo', async () => {
    sequence(await open(pair), 2, 3)
    await page.evaluate(() => {
      const from = view.state.doc.line(4).from + 'async def '.length
      view.dispatch({ changes: { from, to: from + 5, insert: 'other' } })
    })
    omitted(await current())
    await click('Undo')
    sequence(await current(), 2, 3)
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(3).from, insert: '\n' } }))
    sequence(await current(), 2, 4)
  })

  await t.test('Python awaits omit indirect, nested, conditional, interrupted and unverified sequences', async () => {
    for (const lines of [
      ['await first()', 'if ok:', '    await second(1)'],
      ['if ok:', '    await first()', '    await second(1)'],
      ['async def nested():', '    await first()', '    await second(1)'],
      ['await first()', 'result = [await second(x) for x in xs]'],
      ['await first()', 'await second(x for x in xs)'],
      ['await first()', 'await second(await first())'],
      ['await first()', 'await second(other())'],
      ['await first()', 'work()', 'await second(1)'],
      ['return await first()', 'await second(1)'],
      ['await first()', 'await obj.second(1)'],
      ['await first()', 'await (second)(1)'],
      ['await first()', 'await pending'],
      ['await first()', 'second = remote', 'await second(1)'],
      ['await first()', 'await second(1) if ok else None'],
    ]) omitted(await open(lines), lines.join(' '))
    for (const targets of [
      [], [helpers[0], 'from .other import second'], [...helpers, helpers[1]], [...helpers, 'broken = ('],
      [helpers[0], '@trace', helpers[1]], [helpers[0], 'async def second(x): ...'],
      [helpers[0], 'def second(x): return x'],
    ]) omitted(await open(pair, targets), targets.join(' '))
    omitted(await open(pair, helpers, 'tasks.pyi'))
  })

  await t.test('Python await insights require complete bounded evidence', async () => {
    const clipped = await open(['"""' + 'x'.repeat(801) + '"""', ...pair])
    assert.equal(clipped.partial, true)
    omitted(clipped)
    const many = await open(Array(17).fill('await first()'))
    assert.equal(many.partial, true)
    omitted(many)
    const oversized = await open(pair, [helpers[0], 'async def second(x): return "' + 'x'.repeat(32768) + '"'])
    assert.equal(oversized.rangesPartial, true)
    omitted(oversized)
  })
}
