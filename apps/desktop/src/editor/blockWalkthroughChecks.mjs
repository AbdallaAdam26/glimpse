import assert from 'node:assert/strict'

export async function blockWalkthroughChecks(t, page, open) {
  const steps = path => page.evaluate(path =>
    blockWalkthrough(path, sourceState()[0], contexts.at(-1)), path)

  await t.test('Walkthrough groups JS calls and exits without adjacent declarations or imports', async () => {
    await open('import { load } from "./data"\r\nconst other = 1; function read(x) { check(); log();\r\n' +
      '  if (!x) throw Error("missing")\r\n  return load(x) } function next() {}', 'a.js')
    assert.deepEqual(await steps('a.js'), [
      { line: 2, excerpt: 'function read(x) { check(); log();', description: '2 calls' },
      { line: 3, excerpt: 'if (!x) throw Error("missing")', description: 'Guard condition · Throw · Call to Error' },
      { line: 4, excerpt: 'return load(x) }', description: 'Return · Call to load' },
    ])
    await open('function read() { check(); return load() }')
    assert.deepEqual(await steps('source.ts'), [])
  })

  await t.test('Walkthrough uses absolute Python lines, raise and await, skipping nested scopes', async () => {
    await open('@logged\r\nasync def read(x):\r    def nested(): hidden()\n    if not x:\n' +
      '        raise ValueError()\n    return await fetch(x)', 'a.py')
    assert.deepEqual(await steps('a.py'), [
      { line: 4, excerpt: 'if not x:', description: 'Guard condition' },
      { line: 5, excerpt: 'raise ValueError()', description: 'Raise · Call to ValueError' },
      { line: 6, excerpt: 'return await fetch(x)', description: 'Return · Await · Call to fetch' },
    ])
  })

  await t.test('Walkthrough preserves Rust syntax without inventing a return for tail calls', async () => {
    await open('impl Box {\n    #[inline]\n    fn read(&self) {\n        if done { return; }\n' +
      '        finish()\n    }\n}', 'a.rs')
    assert.deepEqual(await steps('a.rs'), [
      { line: 4, excerpt: 'if done { return; }', description: 'Guard condition · Return' },
      { line: 5, excerpt: 'finish()', description: 'Call to finish' },
    ])
  })

  await t.test('Walkthrough caps folded TypeScript steps and clips long excerpts around the call', async () => {
    const calls = Array.from({ length: 14 }, (_, i) => '  work(' + i + ')')
    await open(['function read(): void {', '  /*' + '🍃'.repeat(100) + '*/ café()', ...calls, '}'].join('\n'),
      'a.ts', 2)
    const result = await steps('a.ts')
    assert.deepEqual(result.map(step => step.line), Array.from({ length: 12 }, (_, i) => i + 2))
    assert.ok(result[0].excerpt.length <= 160)
    assert.doesNotMatch(result[0].excerpt, /[\uD800-\uDFFF]/u)
    assert.match(result[0].excerpt, /café\(\)$/)
    assert.equal(result[0].description, 'Call to café')
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Walkthrough rejects stale snapshots, partial blocks and invalid or blank fact lines', async () => {
    await open('function read() {\n  one()\n\n  two()\n}')
    const before = await steps('source.ts')
    assert.equal(before.length, 2)
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      const [first, second] = block.facts
      const read = () => blockWalkthrough('source.ts', sourceState()[0], block)
      block.facts = [second, { ...first, line: 0 }, { ...first, line: 3 }, { ...first, line: 2.5 }, first]
      const sorted = read()
      block.facts = [first, second]
      block.partial = true
      const partial = read()
      block.partial = false
      const from = view.state.doc.toString().indexOf('two')
      view.dispatch({ changes: { from, to: from + 3, insert: 'newCall' } })
      return { sorted, partial, stale: read() }
    }), { sorted: before, partial: [], stale: [] })
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.deepEqual((await steps('source.ts'))[1],
      { line: 4, excerpt: 'newCall()', description: 'Call to newCall' })
  })
}
