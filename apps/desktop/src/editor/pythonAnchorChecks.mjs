import assert from 'node:assert/strict'

export async function pythonAnchorChecks(t, page, { mount, click, latest }) {
  let key = 1100
  const open = (text, path = 'reader.py', level = 4) => mount(text, path, ++key, false, level, false, true)
  const at = line => page.evaluate(n => {
    const head = view.state.doc.line(n).from
    select([[head, head]])
    return anchors.at(-1)
  }, line)
  const resolve = (text, anchor) => page.evaluate(args => resolveAnchor(...args), [text, anchor])

  await t.test('Python anchors track decorated class, method and nested scopes through folded edits and undo', async () => {
    const text = [
      '@register', 'class Café:', '    @cache(', '        "🌿"', '    )', '    @classmethod',
      '    async def read(cls, key):', '        @wrap', '        def 取得():',
      '            return "🍋"', '        return 取得()', '', 'done = True',
    ].join('\r\n')
    await open(text, 'reader.PY', 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.equal((await at(10)).symbol, 'Café.read.取得')
    const scopes = ['Café', 'Café', ...Array(5).fill('Café.read'), ...Array(3).fill('Café.read.取得'),
      'Café.read', null, '']
    for (const [i, path] of scopes.entries()) {
      const anchor = await at(i + 1)
      if (path === null) {
        assert.equal(anchor, null)
        continue
      }
      assert.equal(anchor.symbol, path)
      assert.match(anchor.fingerprint, /^15[0-9a-f]{32}$/)
      assert.equal(await resolve(text, anchor), i + 1)
    }
    const saved = await at(10)
    assert.equal(saved.excerpt, 'return "🍋"')
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '# intro\n' } }))
    assert.equal(await resolve(await latest(), saved), 11)
    assert.equal((await at(11)).symbol, saved.symbol)
    await click('Undo')
    assert.deepEqual(await at(10), saved)
    assert.equal(await resolve(text.replace('Café', 'Other'), saved), null)
    assert.equal(await resolve(text.replace('🍋', '🍏'), saved), null)
    assert.equal(await resolve(text.replace('            return "🍋"', '            pass'), saved), null)
    const decorator = await at(3)
    assert.equal(await resolve(text.replace('def read', 'def fetch'), decorator), null)
  })

  await t.test('Python stubs disambiguate equal methods by class and reject repeated parents and overloads', async () => {
    const method = '    def read(self) -> str: ...'
    const text = 'class A:\r' + method + '\nclass B:\r\n' + method
    await open(text, 'api.PYI')
    const anchor = await at(4)
    assert.equal(anchor.symbol, 'B.read')
    assert.equal(await resolve(text, anchor), 4)
    assert.equal(await resolve('class B:\n' + method + '\nclass A:\n' + method, anchor), 2)
    assert.equal(await resolve('class A:\n' + method, anchor), null)
    assert.equal(await resolve(text + '\nclass B: ...', anchor), null)
    const repeated = text + '\n    def read(self, x: int) -> str: ...'
    assert.equal(await resolve(repeated, anchor), null)
    await open(repeated, 'api.pyi')
    assert.equal(await at(4), null)
    assert.equal((await at(2)).symbol, 'A.read')
  })

  await t.test('Python rejects malformed parses, ambiguous lines and Unicode-equivalent names', async () => {
    const text = 'def K():\n    return 1'
    await open(text)
    const anchor = await at(2)
    assert.equal(await resolve(text + '\n    return 1', anchor), null)
    assert.equal(await resolve(text + '\ndef K(): return 2', anchor), null)
    assert.equal(await resolve(text + '\ndef broken(', anchor), null)
    await open('def broken(:\n    return 1')
    assert.equal(await at(2), null)
    await open('def 🌿():\n    return 1')
    assert.equal(await at(2), null)
  })

  await t.test('legacy and scoped Python anchors share a revision without reparsing between modes', async () => {
    const source = 'def read(key):\n    return key'
    const legacy = { line: 2, symbol: '', excerpt: 'return key', fingerprint: '10399145342a0d34b8811c9dc500001505' }
    await open(source)
    const scoped = await at(2)
    const result = await page.evaluate(([source, legacy, scoped]) => {
      const parse = pythonParser.startParse
      let parses = 0
      pythonParser.startParse = function (...args) { parses++; return parse.apply(this, args) }
      try {
        const lines = Array.from({ length: 200 }, (_, i) => resolveAnchor(source, i % 2 ? scoped : legacy))
        const changed = source.replace('read', 'other')
        const moved = [scoped, legacy].map(anchor => resolveAnchor(changed, anchor))
        return { lines, moved, parses }
      } finally {
        pythonParser.startParse = parse
      }
    }, [source, legacy, scoped])
    assert.deepEqual(result, { lines: Array(200).fill(2), moved: [null, 2], parses: 2 })
    assert.equal(await resolve('# moved\r' + source, legacy), 3)
    assert.equal(await resolve(source + '\ndef other(key):\n    return key', legacy), null)
    assert.equal(await resolve(source + '\ndef broken(', legacy), 2)
  })

  await t.test('JS and TS fingerprint modes and previously saved anchors remain stable', async () => {
    const source = 'function read(key) {\n  return key\n}'
    for (const [i, ext] of ['js', 'ts', 'jsx', 'tsx'].entries()) {
      await open(source, 'read.' + ext)
      const anchor = await at(2)
      assert.equal(anchor.fingerprint, '1' + (i + 1) + 'd394a77cca3263b8cedfa3c57c78f9b7')
      assert.equal(await resolve('\n' + source, anchor), 3)
    }
  })
}
