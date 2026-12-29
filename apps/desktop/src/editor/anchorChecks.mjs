import assert from 'node:assert/strict'

export async function anchorChecks(t, page, { mount, click, sample, latest }) {
  const current = () => page.evaluate(() => anchors.at(-1))
  const jump = line => page.evaluate(line => window.jump({ line, requestId: line }), line)
  const resolve = (text, anchor) => page.evaluate(([text, anchor]) => resolveAnchor(text, anchor), [text, anchor])
  let key = 300
  const open = (source, path = 'file.ts', level = 4) => mount(source, path, ++key, false, level, false, true)

  const same = (a, b) => page.evaluate(args => sameNoteScope(...args), [a, b])

  await t.test('Saved scope ignores line identity and resolution but distinguishes nested symbols and language modes', async () => {
    const source = 'function outer() {\n  function inner() {\n    return 1\n  }\n  return inner()\n}'
    await open(source)
    const outer = await current()
    await jump(3)
    const inner = await current()
    await jump(5)
    const end = await current()
    assert.equal(await same(outer, end), true)
    assert.equal(await same(outer, inner), false)
    assert.equal(await resolve(source.replace('return inner()', 'return 2'), end), null)
    await open(source.replace('return inner()', 'return 2'))
    await jump(5)
    assert.equal(await same(end, await current()), true)
    await open(source, 'file.js')
    assert.equal(await same(outer, await current()), false)
  })

  await t.test('Saved scope uses the full path even when labels and line content collide', async () => {
    const prefix = 'a'.repeat(128)
    const body = suffix => 'function ' + prefix + suffix + '() {\n  return 1\n}'
    await open(body('One') + '\n' + body('Two'), 'reader.tsx')
    await jump(2)
    const first = await current()
    await jump(5)
    const second = await current()
    assert.equal(first.symbol, prefix)
    assert.equal(second.symbol, first.symbol)
    assert.equal(first.excerpt, second.excerpt)
    assert.equal(await same(first, second), false)
  })

  await t.test('Saved scope recognizes Python nested methods and Rust impl methods', async () => {
    for (const [path, source] of [
      ['reader.py', 'class Box:\n    def read(self):\n        def inner():\n            return 1\n        return inner()'],
      ['reader.rs', 'impl Box {\n    fn read(&self) {\n        fn inner() {\n            work(); }\n        inner();\n    }\n}'],
    ]) {
      await open(source, path)
      await jump(2)
      const method = await current()
      await jump(4)
      const nested = await current()
      await jump(5)
      assert.ok(nested?.symbol, path)
      assert.equal(await same(method, await current()), true, path)
      assert.equal(await same(method, nested), false, path)
    }
  })

  await t.test('Saved scope rejects plain, unknown, malformed and missing associations', async () => {
    await open('function read() {}')
    const anchor = await current()
    assert.equal(await same(anchor, { ...anchor, symbol: 'Read' }), false)
    for (const symbol of ['', '  ', undefined]) {
      const invalid = { ...anchor, symbol }
      assert.equal(await same(invalid, invalid), false)
    }
    const suffix = anchor.fingerprint.slice(2)
    for (const fingerprint of ['10' + suffix, '17' + suffix, '22' + suffix, '12' + suffix.slice(1),
      '12' + 'g'.repeat(32), undefined]) {
      const invalid = { ...anchor, fingerprint }
      assert.equal(await same(invalid, invalid), false)
    }
  })

  await t.test('anchors follow the caret through folds, jumps, edits and undo', async () => {
    await open(sample, 'reader.ts', 2)
    assert.equal((await current()).line, 1)
    assert.equal(await page.evaluate(() => foldCount()), 1)
    await page.evaluate(() => {
      const head = view.state.doc.line(4).from
      select([[head, head]])
    })
    const anchor = await current()
    assert.equal(anchor.line, 4)
    assert.equal(anchor.excerpt, 'const hidden = "e\u0301"')
    assert.equal(anchor.symbol, 'read')
    assert.match(anchor.fingerprint, /^[a-f0-9]{8,64}$/)
    assert.equal(await resolve(sample, anchor), 4)
    await jump(2)
    assert.equal((await current()).excerpt, 'const a = "🌿"')
    await jump(4)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '// start\n' } }))
    assert.equal((await current()).line, 5)
    assert.equal(await resolve(await latest(), anchor), 5)
    await click('Undo')
    assert.deepEqual(await current(), anchor)
    await jump(8)
    assert.equal(await current(), null)
  })

  await t.test('JS and TS sibling functions sharing a closing and opening line have no note scope', async () => {
    const row = '  work() } function second() {'
    const shared = ['function first() {', row, '  done()', '}'].join('\r\n')
    for (const path of ['reader.js', 'reader.ts']) {
      await open(shared, path)
      await jump(2)
      assert.equal(await current(), null, path)
      await page.evaluate(() => {
        const pos = view.state.doc.line(2).from + 22
        select([[pos, pos]])
      })
      assert.equal(await current(), null, path)
      await jump(3)
      assert.equal((await current()).symbol, 'second')
      const control = shared.replace('function first()', 'if (ready)')
      await open(control, path)
      await jump(2)
      const saved = await current()
      assert.equal(saved.symbol, 'second')
      assert.equal(await resolve(control, saved), 2)
      assert.equal(await resolve(shared, saved), null)
    }
  })

  await t.test('JS and TS sibling functions on separate lines keep both boundary anchors', async () => {
    const source = 'function first() {\n  work() }\nfunction second() {\n  done()\n}'
    for (const path of ['reader.js', 'reader.ts']) {
      await open(source, path)
      for (const [line, name] of [[2, 'first'], [3, 'second']]) {
        await jump(line)
        const anchor = await current()
        assert.equal(anchor.symbol, name)
        assert.equal(await resolve(source, anchor), line)
      }
    }
  })

  await t.test('same source only resolves inside a unique enclosing symbol path', async () => {
    const body = '  return fetchData()'
    const source = ['class A {', ' read() {', body, ' }', '}', 'function other(){', body, '}'].join('\n')
    await open(source)
    await jump(3)
    const anchor = await current()
    assert.equal(anchor.symbol, 'A.read')
    assert.equal(await resolve(source, anchor), 3)
    assert.equal(await resolve(source.replace('class A', 'class B'), anchor), null)
    assert.equal(await resolve(source.replace(body, ''), anchor), null)
    assert.equal(await resolve(source.replace(body, body + '\n' + body), anchor), null)
    assert.equal(await resolve(source.replace(body, ' ' + body), anchor), null)
    assert.equal(await resolve(source + '\nclass A {read() {}}', anchor), null)
    assert.equal(await resolve(source.replace('read() {', 'read( {'), anchor), null)
    assert.equal(await resolve(source + '\n' + source, anchor), null)
  })

  await t.test('plain text handles mixed endings, Unicode limits and changed tails', async () => {
    const long = '🌿'.repeat(239) + '🦊tail'
    const source = 'first\r\n \t\r' + long + '\nlast'
    await open(source, 'notes.txt')
    await jump(2)
    assert.equal(await current(), null)
    await jump(3)
    const anchor = await current()
    assert.equal(anchor.symbol, '')
    assert.equal(anchor.excerpt, '🌿'.repeat(239) + '🦊')
    assert.equal(await resolve(source, anchor), 3)
    assert.equal(await resolve('before\r' + source, anchor), 4)
    assert.equal(await resolve(source.replace('tail', 'changed'), anchor), null)
    assert.equal(await resolve(source + '\n' + long, anchor), null)
    assert.equal(await resolve('first\nlast', anchor), null)
    assert.equal(await resolve(source, { ...anchor, excerpt: 'wrong' }), null)
    assert.equal(await resolve(source, { ...anchor, fingerprint: 'deadbeef' }), null)
  })

  await t.test('display separators are flattened while matching retains the full source', async () => {
    const source = 'first\u2028second\u0085third\vlast'
    await open(source, 'text.txt')
    const anchor = await current()
    assert.equal(anchor.excerpt, 'first second third last')
    assert.equal(await resolve(source, anchor), 1)
    assert.equal(await resolve(anchor.excerpt, anchor), null)
  })

  await t.test('nested TSX scopes use full names, including beyond the symbol display limit', async () => {
    const name = 'a'.repeat(140)
    const source = ['function sibling() {} function outer() {', '  const ' + name + ' = () => {',
      '    return <div />', '  }', '}'].join('\n')
    await open(source, 'ui.tsx')
    await jump(3)
    const anchor = await current()
    assert.equal(anchor.symbol, 'outer.' + 'a'.repeat(122))
    assert.equal(await resolve(source, anchor), 3)
    assert.equal(await resolve(source.replace(name, name + 'b'), anchor), null)
  })

  await t.test('a full collection resolves on one revision and invalidates on the next', async () => {
    const rows = Array.from({ length: 200 }, (_, i) => 'entry ' + i)
    await open(rows.join('\n'), 'journal.txt')
    const results = await page.evaluate(() => {
      const source = view.state.doc.toString()
      const notes = [anchors.at(-1)]
      for (let n = 2; n <= view.state.doc.lines; n++) {
        const pos = view.state.doc.line(n).from
        select([[pos, pos]])
        notes.push(anchors.at(-1))
      }
      const moved = 'intro\n' + source
      return [notes.map(anchor => resolveAnchor(moved, anchor)), resolveAnchor(source, notes[0])]
    })
    assert.deepEqual(results, [rows.map((_, i) => i + 2), 1])
  })

  await t.test('enabling and disabling anchor updates tracks the current selection head', async () => {
    await mount('first\nsecond\nthird', 'plain.md', ++key)
    await page.evaluate(() => select([[14, 6]]))
    assert.equal(await current(), undefined)
    await page.evaluate(() => window.jump(undefined, true))
    assert.equal((await current()).line, 2)
    await page.evaluate(() => {
      window.jump(undefined, false)
      select([[0, 0]])
    })
    assert.equal((await current()).line, 2)
    await page.evaluate(() => window.jump(undefined, true))
    assert.equal((await current()).line, 1)
  })
}
