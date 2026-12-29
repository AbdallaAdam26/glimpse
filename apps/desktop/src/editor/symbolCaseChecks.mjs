import assert from 'node:assert/strict'

export async function symbolCaseChecks(t, page, mount, search, hit) {
  const folded = (text, query, path, filter = 'all') => search(text, query, path, filter, true)

  const exact = (text, query, path, filter = 'all', ignoreCase = false) =>
    search(text, query, path, filter, ignoreCase, true)

  await t.test('Exact name excludes partial names and other kinds before counting 100 results', async () => {
    const prefix = Array.from({ length: 105 }, (_, i) => 'function Read' + i + '() {}')
    const source = [...prefix, 'class Read {}', 'function Read() {}', 'function read() {}'].join('\n')
    assert.equal((await search(source, 'Read')).truncated, true)
    const first = hit('Read', 'function', 107, 10)
    assert.deepEqual(await exact(source, 'Read', 'a.ts', 'callable'), { matches: [first], truncated: false })
    assert.deepEqual(await exact(source, 'READ', 'a.ts', 'callable', true),
      { matches: [first, hit('read', 'function', 108, 10)], truncated: false })
    const methods = Array.from({ length: 101 }, (_, i) => 'class A' + i + ' { Read() {} }')
    const capped = await exact(methods.join('\n'), 'Read', 'a.js')
    assert.equal(capped.matches.length, 100)
    assert.equal(capped.truncated, true)
  })

  await t.test('Exact name preserves Unicode spelling and literal punctuation with optional case folding', async () => {
    const prefix = '/* 🌱 */ fn '
    const rust = 'fn Pre𐐀CaféΣ() {}\r\n' + prefix + '𐐀CaféΣ() {}\r\nfn 𐐀CaféΣExtra() {}'
    assert.deepEqual(await exact(rust, '𐐨caféς', 'lib.rs', 'callable', true),
      { matches: [hit('𐐀CaféΣ', 'function', 2, prefix.length + 1)], truncated: false })
    assert.deepEqual((await exact(rust, '𐐨caféς', 'lib.rs')).matches, [])
    const py = 'def Straße(): pass\ndef Straße2(): pass'
    assert.deepEqual((await exact(py, 'STRAẞE', 'a.py', 'callable', true)).matches, [hit('Straße', 'function', 1, 5)])
    assert.deepEqual((await exact(py, 'STRASSE', 'a.py', 'callable', true)).matches, [])
    const js = 'class Box { "Read.*"() {} "ReadAll"() {} $Read() {} }'
    assert.deepEqual((await exact(js, '"read.*"', 'a.js', 'callable', true)).matches, [hit('"Read.*"', 'method', 1, 13)])
    assert.deepEqual((await exact(js, 'read.*', 'a.js', 'callable', true)).matches, [])
    assert.deepEqual((await exact(js, '$Read', 'a.js')).matches.map(m => m.name), ['$Read'])
  })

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
