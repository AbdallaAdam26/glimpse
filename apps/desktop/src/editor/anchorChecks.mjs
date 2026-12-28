import assert from 'node:assert/strict'

export async function anchorChecks(t, page, { mount, click, sample, latest }) {
  const current = () => page.evaluate(() => anchors.at(-1))
  const jump = line => page.evaluate(line => window.jump({ line, requestId: line }), line)
  const resolve = (text, anchor) => page.evaluate(([text, anchor]) => resolveAnchor(text, anchor), [text, anchor])
  let key = 300
  const open = (source, path = 'file.ts', level = 4) => mount(source, path, ++key, false, level, false, true)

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
