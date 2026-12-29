import assert from 'node:assert/strict'

export async function objectReturnChecks(t, page, { open, summary, jump, click }) {
  await t.test('Object return summaries cite folded returns and update the exact rename through edits and undo', async () => {
    const source = ['function describe(id: number, displayName: string) {',
      '  return {', '    id,', '    name: displayName,', '  }', '}'].join('\r\n')
    await open(source, 'describe.ts', 2)
    const expected = { text: 'Returns an object with id and name (from displayName).', line: 2 }
    assert.deepEqual(await summary(), expected)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    const rename = value => page.evaluate(value => {
      const line = view.state.doc.line(4)
      const from = line.from + line.text.indexOf(': ') + 2
      view.dispatch({ changes: { from, to: line.to - 1, insert: value }, userEvent: 'input.paste' })
    }, value)
    await rename('title')
    assert.deepEqual(await summary(), { line: 2, text: 'Returns an object with id and name (from title).' })
    await rename('lookup()')
    assert.equal(await summary(), undefined)
    await click('Undo')
    assert.deepEqual(await summary(), { line: 2, text: 'Returns an object with id and name (from title).' })
    await click('Undo')
    assert.deepEqual(await summary(), expected)
    assert.equal(await page.evaluate(() => sourceState()[0]), source)
  })

  await t.test('Object returns preserve key order in concise arrows, functions and methods', async () => {
    await open(['const one = id => ({ id })', 'const pair = (x, y) => (', '  { left: x, right: y }', ')',
      'function all() { return { a, b, c, d } }', 'class Item {', '  read() { return { $id: _id, name } }', '}'].join('\n'), 'keys.js')
    for (const [line, text] of [
      [1, 'Returns an object with id.'],
      [3, 'Returns an object with left (from x) and right (from y).'],
      [5, 'Returns an object with a, b, c, and d.'],
      [7, 'Returns an object with $id (from _id) and name.'],
    ]) {
      await jump(line)
      assert.deepEqual(await summary(), { line, text })
    }
  })

  await t.test('Object returns omit ambiguous, partial, computed and oversized shapes', async () => {
    for (const fields of [
      '', '...rest', 'id, ...rest', 'id, id', 'id: id, id: other', 'id, id: other', 'name: a, name: b', 'id,,name', ',id',
      'get id() { return x }', 'set id(x) {}', 'id() {}', '[id]: name', '["id"]: name', '"id": name',
      '__proto__', '__proto__: item', 'name: __proto__', 'class', 'true', 'name: null', 'name: "fixture"',
      'name: item.id', 'name: read()', 'name: { id }', 'name: [id]', 'name: () => id', 'name: id as string',
      'id: ok ? a : b', 'id: x + y', 'id = item', 'id:', 'id, name, extra, more, last',
      'id, ' + 'x'.repeat(49), ['a', 'b', 'c'].map(key => key.repeat(36)).join(', '),
    ]) {
      await open('function build() { return { ' + fields + ' } }')
      assert.equal(await summary(), undefined, fields)
    }
    for (const code of [
      'async function build() { return { id } }', 'function* build() { return { id } }',
      'const build = async id => ({ id })', 'function build() { return\n{ id } }',
      'function build() { log(); return { id } }', 'function build() { return { id }',
      'function build() { return /*\n*/ { id } }',
      'function build() { return { id } }\nfunction broken(',
      'const build = id => ({' + ' '.repeat(300) + 'id})',
      '/**' + 'x'.repeat(805) + '*/ function build() { return { id } }',
    ]) {
      await open(code)
      assert.equal(await summary(), undefined, code.slice(0, 80))
    }
  })
}
