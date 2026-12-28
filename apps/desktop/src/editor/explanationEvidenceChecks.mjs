import assert from 'node:assert/strict'

export async function explanationEvidenceChecks(t, page, open) {
  const read = (path, lines) => page.evaluate(({ path, lines }) => {
    const block = contexts.at(-1)
    return lines.map(line => explanationEvidence(path, sourceState()[0], block, line))
  }, { path, lines })

  await t.test('Evidence isolates both edges of same-line declarations and excludes supporting source', async () => {
    const declaration = 'function read() { return first("🌿") }'
    await open('function first(x) { return x }\r\nconst a = "🍃"; ' + declaration + ' function next() {}', 'a.js')
    assert.deepEqual(await read('a.js', [1, 2, 3]), [undefined, declaration, undefined])
  })

  await t.test('Evidence uses absolute decorated lines and omits blank lines across mixed endings', async () => {
    await open('# outside\r\n@logged\rdef read():\r\n    \n    return "🌿"\r\nother = 2', 'a.py')
    assert.deepEqual(await read('a.py', [1, 2, 3, 4, 5, 6]),
      [undefined, '@logged', 'def read():', undefined, 'return "🌿"', undefined])
  })

  await t.test('Evidence clips UTF-16 safely and keeps a single line without changing folds or selection', async () => {
    const prefix = '// ' + 'a'.repeat(155)
    const exact = prefix + '🌿'
    await open('function read() {\r\n  ' + exact + '\r\n  ' + exact + 'extra\r\n  // a\u2028b\u2029c\r\n  return 1\r\n}', 'a.ts', 2)
    const state = () => page.evaluate(() => [foldCount(), view.state.selection.toJSON(), sourceState()])
    const before = await state()
    assert.ok(before[0] > 0)
    assert.deepEqual(await read('a.ts', [2, 3, 4]), [exact, prefix + '…', '// a b c'])
    assert.deepEqual(await state(), before)
  })

  await t.test('Evidence rejects invalid lines, stale text and forged block boundaries', async () => {
    await open('function read() { return 1 } function next() {}')
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      const text = sourceState()[0]
      const get = (line, value = text) => explanationEvidence('source.ts', value, block, line)
      const invalid = [0, -1, 1.5, NaN, Infinity, '1'].map(line => get(line))
      invalid.push(get(1, text.replace('1', '2')))
      const [range] = block.sourceRanges
      block.sourceRanges = [{ ...range, to: text.length }]
      invalid.push(get(1))
      block.sourceRanges = [range, range]
      invalid.push(get(1))
      return invalid
    }), Array(9).fill(undefined))
  })
}
