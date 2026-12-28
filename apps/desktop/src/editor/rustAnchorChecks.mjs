import assert from 'node:assert/strict'

export async function rustAnchorChecks(t, page, { mount, click, latest }) {
  let id = 6600
  const open = (text, level = 4, path = 'src/lib.rs') => mount(text, path, ++id, false, level, false, true)
  const at = line => page.evaluate(n => {
    const head = view.state.doc.line(n).from
    select([[head, head]])
    return anchors.at(-1)
  }, line)
  const resolve = (text, anchor) => page.evaluate(args => resolveAnchor(...args), [text, anchor])

  await t.test('Rust anchors follow folded Unicode methods and attributes through moved impls, edits and undo', async () => {
    const method = '    #[inline]\r\n    fn 取得(&self) {\r\n        log("🌿");\r\n    }'
    const owner = name => 'impl ' + name + ' {\r\n' + method + '\r\n}'
    const first = owner('Café')
    const second = owner('𐐀Data')
    const text = first + '\r\n' + second
    await open(text, 2, 'src/lib.RS')
    assert.ok(await page.evaluate(() => foldCount() > 0))
    const a = await at(4)
    const b = await at(10)
    assert.equal(a.symbol, 'Café.取得')
    assert.equal(b.symbol, '𐐀Data.取得')
    assert.equal(b.excerpt, 'log("🌿");')
    assert.match(b.fingerprint, /^16[0-9a-f]{32}$/)
    assert.equal((await at(8)).symbol, b.symbol)
    assert.equal(await resolve(text, a), 4)
    assert.equal(await resolve(text, b), 10)
    assert.equal(await resolve(second + '\r' + first, b), 4)
    assert.equal(await resolve(first, b), null)
    assert.equal(await resolve(text.replace('𐐀Data', 'Other'), b), null)
    assert.equal(await resolve(text.replaceAll('🌿', '🍃'), b), null)
    assert.equal(await resolve(text.replaceAll('取得', 'load'), b), null)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '// intro\n' } }))
    assert.equal(await resolve(await latest(), b), 11)
    assert.equal((await at(11)).symbol, b.symbol)
    await click('Undo')
    assert.deepEqual(await at(10), b)
    assert.equal(await latest(), text)
  })

  await t.test('Rust trait and generic impl anchors distinguish otherwise identical lines', async () => {
    const block = header => 'impl ' + header + ' {\n    fn read(&self) {\n        act();\n    }\n}'
    const text = ['Device', 'Read for Device', 'Other for Device', 'Wrap<u8>', 'Wrap<u16>'].map(block).join('\n')
    await open(text)
    for (const [i, name] of ['Device', '<Device as Read>', '<Device as Other>', 'Wrap<u8>', 'Wrap<u16>'].entries()) {
      const line = i * 5 + 3
      const anchor = await at(line)
      assert.equal(anchor.symbol, name + '.read')
      assert.equal(await resolve(text, anchor), line)
    }
    const method = await at(3)
    assert.equal(await resolve(text + '\nimpl Device { fn write(&self) {} }', method), 3)
    assert.equal(await resolve(text + '\nimpl Device { fn read(&self) {} }', method), null)
    assert.equal(await resolve(text + '\nimpl Device { fn r#read(&self) {} }', method), null)
    const nested = 'fn Device() {\n    fn read() {\n        act();\n    }\n}'
    assert.equal(await resolve(nested, method), null)
    await open(block('Read for &Device'))
    assert.equal(await at(3), null)
  })

  await t.test('Rust nested functions reject repeated parents, ambiguous lines and malformed revisions', async () => {
    const text = 'mod api {\n fn outer() {\n  fn r#match() {\n   act();\n  }\n }\n}'
    await open(text)
    const nested = await at(4)
    assert.equal(nested.symbol, 'mod api::outer::r#match')
    assert.equal(await resolve(text.replace('api', 'util'), nested), null)
    assert.equal(await resolve(text.replace('outer', 'other'), nested), null)
    for (const changed of [
      text.replace('act();', 'act();\n   act();'),
      text.replace('fn outer()', 'fn outer() {}\n fn outer()'),
      text + '\nmod api {}', text + '\nfn broken( {',
    ]) {
      assert.equal(await resolve(changed, nested), null)
      await open(changed)
      assert.equal(await at(changed.includes('outer() {}') ? 5 : 4), null)
    }
    await open('fn a() {} fn b() {}')
    assert.equal(await at(1), null)
    await open('fn café() {\n    act();\n}\nfn cafe\u0301() {}')
    assert.equal(await at(2), null)
  })

  await t.test('Rust keeps legacy plain anchors independent of parser state and caches both modes', async () => {
    const text = 'fn read() {\n    act();\n}'
    await open(text, 4, 'old.txt')
    const legacy = await at(2)
    assert.equal(legacy.symbol, '')
    assert.match(legacy.fingerprint, /^10/)
    await open(text)
    const scoped = await at(2)
    assert.equal(scoped.symbol, 'read')
    const moved = '// before\r' + text
    assert.deepEqual(await page.evaluate(([source, legacy, scoped]) => {
      const parse = rustParser.startParse
      let count = 0
      rustParser.startParse = function (...args) { count++; return parse.apply(this, args) }
      try {
        const hits = Array.from({ length: 200 }, (_, i) => resolveAnchor(source, i % 2 ? scoped : legacy))
        return [count, hits]
      } finally {
        rustParser.startParse = parse
      }
    }, [moved, legacy, scoped]), [1, Array(200).fill(3)])
    const renamed = text.replace('read', 'load')
    assert.equal(await resolve('fn read();\n' + text, scoped), null)
    assert.equal(await resolve(renamed, legacy), 2)
    assert.equal(await resolve(renamed, scoped), null)
    assert.equal(await resolve(text + '\nfn broken(', legacy), 2)
    assert.equal(await resolve(text + '\n' + renamed, legacy), null)
    assert.equal(await resolve(text + '\n' + renamed, scoped), 2)
  })
}
