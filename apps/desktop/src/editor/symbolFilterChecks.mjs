import assert from 'node:assert/strict'

export async function symbolFilterChecks(t, search, hit) {
  await t.test('symbol kind filters preserve source order and partition JS and TS declarations', async () => {
    const js = ['class FindClass { FindMethod() {} }', 'const FindArrow = () => 1',
      'function FindFn() {}', 'const FindValue = 1', 'let FindVariable = 2']
    const ts = ['interface FindInterface {}', 'enum FindEnum { A }', 'type FindType = number', 'namespace FindSpace {}']
    for (const ext of ['js', 'jsx', 'ts', 'tsx']) {
      const typed = ext.startsWith('ts')
      const text = [...js, ...(typed ? ts : [])].join('\r\n')
      const find = filter => search(text, 'Find', 'src/view.' + ext, filter)
      assert.deepEqual(await find('all'), await find())
      assert.deepEqual((await find('callable')).matches.map(item => item.name), ['FindMethod', 'FindArrow', 'FindFn'])
      assert.deepEqual((await find('type')).matches.map(item => item.kind),
        typed ? ['class', 'interface', 'enum', 'type'] : ['class'])
      assert.deepEqual((await find('other')).matches.map(item => item.kind),
        typed ? ['constant', 'variable', 'namespace'] : ['constant', 'variable'])
    }
  })

  await t.test('Python and Rust filtered hits preserve Unicode spelling, UTF-16 columns and case', async () => {
    for (const path of ['a.py', 'a.pyi']) {
      const text = 'class ReadÉ:\r\n    def ReadÉMethod(self): ...\r\ndef ReadÉFn(): ...'
      assert.deepEqual(await search(text, 'ReadÉ', path, 'type'),
        { matches: [hit('ReadÉ', 'class', 1, 7)], truncated: false })
      assert.deepEqual((await search(text, 'ReadÉ', path, 'callable')).matches,
        [hit('ReadÉMethod', 'method', 2, 9), hit('ReadÉFn', 'function', 3, 5)])
      assert.deepEqual((await search(text, 'ReadÉ', path, 'other')).matches, [])
    }
    const prefix = 'impl ReadStruct { /* 🌿 */ fn '
    const rust = ['struct ReadStruct;', 'trait ReadTrait {}', 'union ReadUnion { n: u8 }',
      prefix + 'Read𐐀(&self) {} }', 'mod ReadModule;', 'static ReadStatic: i32 = 1;'].join('\r\n')
    const find = (filter, query = 'Read') => search(rust, query, 'lib.rs', filter)
    assert.deepEqual((await find('type')).matches.map(item => item.kind), ['struct', 'trait', 'union'])
    assert.deepEqual((await find('other')).matches.map(item => item.kind), ['module', 'static'])
    assert.deepEqual(await find('callable'), { matches: [hit('Read𐐀', 'method', 4, prefix.length + 1)], truncated: false })
    assert.deepEqual((await find('callable', 'read')).matches, [])
  })

  await t.test('only eligible symbol kinds count toward the 100-hit cap and clipped-name omissions', async () => {
    const prefix = Array.from({ length: 101 }, (_, i) => 'const read' + i + ' = 0')
    prefix.push('const read' + 'é'.repeat(64) + ' = 0')
    const functions = Array.from({ length: 100 }, (_, i) => 'function readFn' + i + '() {}')
    const source = [...prefix, ...functions, 'class readClass {}'].join('\n')
    const find = (filter, text = source) => search(text, 'read', 'src/read.ts', filter)
    const callable = await find('callable')
    assert.equal(callable.matches.length, 100)
    assert.equal(callable.truncated, false)
    assert.deepEqual(callable.matches.at(-1), hit('readFn99', 'function', 202, 10))
    assert.deepEqual(await find('callable', source + '\nfunction readExtra() {}'), { ...callable, truncated: true })
    assert.deepEqual(await find('type'), { matches: [hit('readClass', 'class', 203, 7)], truncated: false })
    assert.equal((await find('other')).truncated, true)
    assert.equal(await find('type', source + '\nfunction broken('), null)
  })
}
