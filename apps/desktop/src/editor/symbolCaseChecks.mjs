import assert from 'node:assert/strict'

export async function symbolCaseChecks(t, page, mount, search, hit) {
  const folded = (text, query, path, filter = 'all') => search(text, query, path, filter, true)

  await t.test('Ignore case uses Unicode simple folding and keeps exact names and UTF-16 columns', async () => {
    for (const ext of ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'cts', 'py', 'pyi', 'rs']) {
      const path = 'Src/Reader.' + ext
      const prefix = ext.startsWith('py') ? 'def ' : '/* 🌱 */ ' + (ext === 'rs' ? 'fn ' : 'function ')
      const text = '\r\n' + prefix + 'CaféΣ()' + (ext.startsWith('py') ? ': ...' : ' {}')
      const expected = hit('CaféΣ', 'function', 2, prefix.length + 1)
      assert.deepEqual(await folded(text, 'AFÉς', path, 'callable'), { matches: [expected], truncated: false }, path)
      assert.deepEqual((await search(text, 'AFÉς', path)).matches, [])
      assert.deepEqual((await folded(text, 'cafe', path)).matches, [])
    }
    const text = 'function 𐐀Straße() {}'
    assert.deepEqual((await folded(text, '𐐨s', 'a.js')).matches, [hit('𐐀Straße', 'function', 1, 10)])
    assert.deepEqual((await folded(text, 'STRASSE', 'a.js')).matches, [])
  })

  await t.test('Ignore case treats regex syntax as literal symbol text', async () => {
    const text = 'class Box { "Read.*[A]+(x)?^$|{}"() {} ReadAll() {} }'
    for (const query of ['read.*', '[a]+(X)?', '^$|{}', '[', '*']) {
      assert.deepEqual((await folded(text, query, 'a.ts')).matches, [hit('"Read.*[A]+(x)?^$|{}"', 'method', 1, 13)])
    }
    for (const query of ['read.+', 'read|box', '\\w', '\\']) {
      assert.deepEqual((await folded(text, query, 'a.ts')).matches, [])
    }
  })

  await t.test('Ignore case keeps kind filtering before caps and enforces UTF-8 bounds', async () => {
    const text = 'class Read {}\n' + Array.from({ length: 100 }, (_, i) => 'function Read' + i + '() {}').join('\n')
    const full = await folded(text, 'read', 'a.ts', 'callable')
    assert.equal(full.matches.length, 100)
    assert.equal(full.truncated, false)
    assert.deepEqual(await folded(text + '\nfunction READMore() {}', 'read', 'a.ts', 'callable'), { ...full, truncated: true })
    const name = 'É'.repeat(64)
    assert.deepEqual(await folded('fn ' + name + 'x() {}\nfn ' + name + '() {}', name.toLowerCase(), 'a.rs'),
      { matches: [hit(name, 'function', 2, 4)], truncated: true })
    assert.equal(await folded(text, name + 'x', 'a.ts'), null)
    assert.equal(await folded('def Read(', 'read', 'a.py'), null)
  })

  await t.test('Ignore case results still reject case-only changes in the live buffer', async () => {
    const text = 'function Read() {}'
    const [result] = (await folded(text, 'read', 'a.ts')).matches
    await mount(text, 'a.ts', 'symbol-case', false, 4)
    const state = await page.evaluate(({ name, column, line }) => {
      const request = requestId => jump(undefined, false, undefined, undefined, { line, column, query: name, requestId })
      request(1)
      const { from, to } = view.state.selection.main
      const selected = view.state.sliceDoc(from, to)
      view.dispatch({ changes: { from, to: from + 1, insert: 'r' }, selection: { anchor: 0 } })
      request(2)
      return [selected, searchResults, view.state.selection.main.head]
    }, result)
    assert.equal(state[0], 'Read')
    assert.deepEqual(state[1][0], [1, null])
    assert.match(state[1][1][1], /no longer matches/)
    assert.equal(state[2], 0)
  })
}
