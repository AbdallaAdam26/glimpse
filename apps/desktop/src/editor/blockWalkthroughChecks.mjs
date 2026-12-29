import assert from 'node:assert/strict'
import { loopChecks } from './loopChecks.mjs'
import { rustWalkthroughChecks } from './rustWalkthroughChecks.mjs'
import { jsExceptionChecks } from './jsExceptionChecks.mjs'
import { pythonExceptionChecks } from './pythonExceptionChecks.mjs'

export async function blockWalkthroughChecks(t, page, open) {
  await loopChecks(t, page, open)
  await jsExceptionChecks(t, page, open)
  await pythonExceptionChecks(t, page, open)
  await rustWalkthroughChecks(t, page, open)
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

  await t.test('JS defaults distinguish nullish and falsy values without adding duplicate insights', async () => {
    await open('function read(x) {\r\n  const value = x ?? 0\r\n  return value || 7\r\n}', 'a.js')
    assert.deepEqual(await steps('a.js'), [
      { line: 2, excerpt: 'const value = x ?? 0', description: '?? falls back only for null or undefined' },
      { line: 3, excerpt: 'return value || 7', description: 'Return · || falls back for any falsy value' },
    ])
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      return [block.facts.map(f => f.kind), block.insights ?? []]
    }), [['return'], []])
  })

  await t.test('TS defaults follow the operator line and reject a stale same-length edit', async () => {
    await open('function read(x: string) {\n  const result = (x\n    ?? "🌱")\n  return result\n}', 'a.ts', 2)
    assert.deepEqual((await steps('a.ts'))[0], {
      line: 3, excerpt: '?? "🌱")', description: '?? falls back only for null or undefined',
    })
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      for (const [start, end] of foldOffsets()) setFold(start, end, true)
      const from = view.state.doc.toString().indexOf('??')
      view.dispatch({ changes: { from, to: from + 2, insert: '||' } })
      return [view.state.sliceDoc(from, from + 2), blockWalkthrough('a.ts', sourceState()[0], block)]
    }), ['||', []])
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.deepEqual((await steps('a.ts'))[0], {
      line: 3, excerpt: '|| "🌱")', description: '|| falls back for any falsy value',
    })
  })

  await t.test('Operator text, nested scopes and logical conditions add no default steps', async () => {
    await open(['function read(x, y) {', '  // x ?? y', '  const label = "x || y"',
      '  const inner = () => x ?? y', '  if (x || y) return label', '  return "??" /* || */', '}'].join('\n'))
    assert.deepEqual((await steps('source.ts')).map(s => [s.line, s.description]),
      [[5, 'Guard condition · Return'], [6, 'Return']])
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

  for (const [path, header, first, second, end] of [
    ['a.js', 'function read() {', 'work();', 'return 7;', '}'],
    ['a.ts', 'async function read() {', 'await fetchData();', 'throw error;', '}'],
    ['a.py', 'def read():', 'work()', 'raise Missing()', ''],
    ['a.rs', 'fn read() {', 'work();', 'return 7;', '}'],
  ]) {
    await t.test(path + ' Walkthrough anchors long excerpts at syntax after string and comment decoys', async () => {
      const row = code => {
        const decoy = 'decoy ' + code + ' ' + '🌿'.repeat(100)
        const prefix = path === 'a.py' ? 'label = "' + decoy + '"; ' : '/* ' + decoy + ' */ '
        return '    ' + prefix + code
      }
      await open(['', header, row(first), row(second), end].join('\r\n'), path, 2)
      const result = await steps(path)
      assert.deepEqual(result.map(s => s.line), [3, 4])
      for (const [i, code] of [first, second].entries()) {
        const { excerpt } = result[i]
        assert.ok(excerpt.endsWith(code), excerpt)
        assert.doesNotMatch(excerpt, /decoy|[\uD800-\uDFFF]/u)
        assert.ok(excerpt.length <= 160)
      }
      assert.ok(await page.evaluate(() => contexts.at(-1).facts.every(f => !('from' in f) && !('to' in f))))
    })
  }

  await t.test('Walkthrough uses block-relative guard positions and refuses detached facts on a decoy line', async () => {
    const text = 'const prior = 1; function read(x) { /* if (!x) ' + 'a'.repeat(210) +
      ' */ if (!x) return 0;\r\n  finish(); // if (!x)\r\n}'
    await open(text, 'guard.ts')
    const result = await steps('guard.ts')
    assert.match(result[0].excerpt, /if \(!x\) return 0;$/)
    assert.equal(result[0].description, 'Guard condition · Return')
    const changed = await page.evaluate(() => {
      const block = contexts.at(-1)
      const guard = block.facts.find(fact => fact.kind === 'guard')
      guard.line = 2
      return blockWalkthrough('guard.ts', sourceState()[0], block)
    })
    assert.deepEqual(changed.map(step => step.description), ['Return', 'Call to finish'])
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
