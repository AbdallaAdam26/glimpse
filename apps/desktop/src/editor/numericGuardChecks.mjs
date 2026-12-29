import assert from 'node:assert/strict'

export async function numericGuardChecks(t, { open, summary }) {
  const source = `function above(row, min) {
  if (!row || typeof row !== 'object') return false;
  if (!('size' in row)) return false;
  const count = row.size;
  if (typeof count !== 'number') { return false; }
  return count>min;
}`
  await t.test('Numeric property checks follow renamed identifiers and the first guard line', async () => {
    for (const op of ['>', '>=', '<', '<=']) {
      const code = source.replace('count>min', 'count' + op + 'min')
      const text = 'Returns true only if row has a numeric size and count ' + op + ' min.'
      await open(code, 'above.js')
      assert.deepEqual(await summary(), { line: 2, text })
      await open(code.replace('row, min', 'input: string, min: number').replace('{', '{\n  const row = load(input);'))
      assert.deepEqual(await summary(), { line: 3, text })
    }
  })

  await t.test('Numeric property checks keep the ordinary guard summary for different evidence', async () => {
    for (const [from, to] of [
      ['!row', '!other'], ['||', '&&'], ['!==', '!='], ["'object'", "'string'"],
      ['in row', 'in other'], ["'size'", "'length'"], ['row.size', 'row.length'],
      ['row.size', 'other.size'], ['row.size', 'convert(row.size)'], ['typeof count', 'typeof other'],
      ["'number'", "'boolean'"], ["'number'", "'string'"], ["!== 'number'", "=== 'number'"],
      ['const count', 'const other'], ['count>min', 'other>min'], ['count>min', 'min>count'],
      ['count>min', 'count>count'], ['count>min', 'min<=count'], ['count>min', 'other>=min'],
      ['count>min', 'count==min'], ['count>min', 'count===min'],
      ['count>min', 'count!=min'], ['count>min', 'count!==min'],
      ['const count', 'const extra = log(); const count'], ['row, min', 'row, min, count'],
    ]) {
      await open(source.replace(from, to))
      assert.match((await summary()).text, /^Returns false if any of three guards match /, to)
    }
  })

  await t.test('Numeric property checks skip indirect, malformed or misleading lookalikes', async () => {
    for (const code of [
      source.replace('row.size', 'row?.size'), source.replace('row.size', 'row[key]'),
      source.replace('row.size', 'row.size()'), source.replace('row.size', 'other.size /* row.size */'),
      source.replace('!row', '!probe(row)'), source.replace('min;', 'min();'),
      source.replace('row.size', 'row.'), source.replace('false', 'true'),
      source.replaceAll('false', 'null'), source.replace('count>min', 'count>'),
      source.replace('const count = row.size;', '').replace('if (!row', 'const count = row.size; if (!row'),
      ...['const other = load(input);', 'const row = load(probe(input));', 'const row = api.load(input);']
        .map(setup => source.replace('row, min', 'input, min').replace('{', '{ ' + setup)),
    ]) {
      await open(code)
      assert.doesNotMatch((await summary())?.text ?? '', /Returns true only if/, code)
    }
  })
}
