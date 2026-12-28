import assert from 'node:assert/strict'

export async function jsExceptionChecks(t, page, open) {
  const steps = path => page.evaluate(path => blockWalkthrough(path, sourceState()[0], contexts.at(-1)), path)

  await t.test('Folded TS links try, catch and finally to their keywords without changing facts', async () => {
    await open(['function read(path: string) {', '  try {', '    return load(path)', '  } /* catch */',
      '  catch (error) { report(error) }', '  finally { close() }', '}'].join('\r\n'), 'read.ts', 2)
    const folds = await page.evaluate(() => foldOffsets())
    assert.ok(folds.length)
    assert.deepEqual(await steps('read.ts'), [
      { line: 2, excerpt: 'try {', description: 'Try block with exception handling' },
      { line: 3, excerpt: 'return load(path)', description: 'Return · Call to load' },
      { line: 5, excerpt: 'catch (error) { report(error) }', description: 'Exception handler · Call to report' },
      { line: 6, excerpt: 'finally { close() }', description: 'Finally clause · Call to close' },
    ])
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).facts.map(f => f.kind)), ['return', 'call', 'call', 'call'])
    assert.deepEqual(await page.evaluate(() => foldOffsets()), folds)
  })

  await t.test('JS includes nested try statements but excludes callback, class and text lookalikes', async () => {
    await open(['function read() {', '  const label = "try {} catch {}"', '  // finally {}',
      '  queue(() => { try { hidden() } catch {} })', '  class Inner { run() { try {} finally {} } }',
      '  try {', '    try {} catch {}', '  } finally {}', '}'].join('\n'), 'read.js')
    assert.deepEqual((await steps('read.js')).map(s => [s.line, s.description]), [
      [4, 'Call to queue'], [6, 'Try block with a finally clause'],
      [7, 'Try block with exception handling · Exception handler'], [8, 'Finally clause'],
    ])
  })

  await t.test('Walkthrough rejects bare try and stale clauses after unsaved JS edits', async () => {
    await open('function read() {\n  try {\n    load()\n    close()\n  }\n}', 'read.js')
    assert.deepEqual(await steps('read.js'), [])
    await open('function read() {\n  try { load() }\n  catch () { close() }\n}', 'read.js')
    assert.deepEqual(await steps('read.js'), [])
    await open('function read() {\n  try {}\n  catch   {}\n}', 'read.js')
    assert.equal((await steps('read.js'))[1].description, 'Exception handler')
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      const from = view.state.doc.toString().indexOf('catch')
      view.dispatch({ changes: { from, to: from + 7, insert: 'finally' } })
      return blockWalkthrough('read.js', sourceState()[0], block)
    }), [])
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.deepEqual((await steps('read.js'))[1], { line: 3, excerpt: 'finally {}', description: 'Finally clause' })
  })

  await t.test('JS exception clauses share the twelve-step walkthrough cap', async () => {
    await open('function read() {\n' + '  try {}\n  catch {}\n'.repeat(7) + '}', 'read.js')
    assert.deepEqual((await steps('read.js')).map(s => s.line), Array.from({ length: 12 }, (_, i) => i + 2))
  })
}
