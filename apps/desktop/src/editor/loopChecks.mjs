import assert from 'node:assert/strict'

export async function loopChecks(t, page, open) {
  const steps = path => page.evaluate(path => blockWalkthrough(path, sourceState()[0], contexts.at(-1)), path)

  await t.test('Folded TS loops cite header keywords in order and leave serialized facts unchanged', async () => {
    const source = ['function read(rows: number[]) {', '  for (const row of rows) {',
      '    while (ready(row)) {}', '  }', '  for (let i = 0; i < 2; i++) {}', '}'].join('\r\n')
    await open(source, 'loops.ts', 2)
    assert.deepEqual(await steps('loops.ts'), [
      { line: 2, excerpt: 'for (const row of rows) {', description: 'For loop' },
      { line: 3, excerpt: 'while (ready(row)) {}', description: 'While loop · Call to ready' },
      { line: 5, excerpt: 'for (let i = 0; i < 2; i++) {}', description: 'For loop' },
    ])
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).facts), [{ kind: 'call', label: 'ready', line: 3 }])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
  })

  await t.test('Python loops exclude comprehensions, strings, comments, classes and local functions', async () => {
    await open(['async def read(rows):', '    """while x: for y in rows"""', '    # for y in rows:',
      '    names = [x for x in rows]', '    def nested():', '        while ready: pass',
      '    class Nested:', '        for x in rows: pass', '    async for row in rows:',
      '        while ready: pass'].join('\n'), 'loops.py', 2)
    assert.deepEqual(await steps('loops.py'), [
      { line: 9, excerpt: 'async for row in rows:', description: 'For loop' },
      { line: 10, excerpt: 'while ready: pass', description: 'While loop' },
    ])
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).facts), [])
  })

  await t.test('JS loop steps exclude nested scopes, comments, strings and do-while tails', async () => {
    await open(['function read(rows) {', '  // for (;;) {}', '  const label = "while (ready) {}"',
      '  function child() { for (;;) {} }', '  const cb = () => { while (ready) {} }',
      '  class Nested { run() { for (;;) {} } }', '  do {} while (ready)',
      '  for (const key in rows) {}', '  return rows', '}'].join('\n'), 'loops.js')
    assert.deepEqual((await steps('loops.js')).map(s => [s.line, s.description]), [[8, 'For loop'], [9, 'Return']])
  })

  await t.test('Loop and exception headers on one line share a step in source order', async () => {
    await open('function read() {\n  while (ready) { try { work() }\n    finally { clean() } }\n}')
    assert.deepEqual((await steps('source.ts')).map(step => step.description),
      ['While loop · Try block with a finally clause · Call to work', 'Finally clause · Call to clean'])
  })

  await t.test('Loop steps respect the cap and reject stale or partial snapshots', async () => {
    await open('def read(rows):\n' + '    for x in rows: pass\n'.repeat(15), 'loops.py')
    assert.deepEqual((await steps('loops.py')).map(s => s.line), Array.from({ length: 12 }, (_, i) => i + 2))
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      const from = view.state.doc.line(2).from
      view.dispatch({ changes: { from, to: view.state.doc.line(2).to, insert: '    while ready: pass' } })
      return blockWalkthrough('loops.py', sourceState()[0], block)
    }), [])
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.equal((await steps('loops.py'))[0].description, 'While loop')
    await open('function read() {\n  while (ready) {}\n  for (;;) {}\n' + '  work()\n'.repeat(33) + '}')
    assert.equal(await page.evaluate(() => contexts.at(-1).partial), true)
    assert.deepEqual(await steps('source.ts'), [])
  })
}
