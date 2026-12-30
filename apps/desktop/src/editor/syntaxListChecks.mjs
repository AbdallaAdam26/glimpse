import assert from 'node:assert/strict'

export async function syntaxListChecks(t, page, { mount, run, previous }) {
  let key = 39700
  const toggle = enabled => page.evaluate(value => listIssues(value), enabled)
  const latest = () => page.evaluate(() => issueLists.at(-1))
  const count = () => page.evaluate(() => issueLists.length)
  const open = async (path, text, level = 4) => {
    await mount(text, path, ++key, false, level)
    assert.equal(await count(), 0)
    await toggle(true)
    assert.equal(await count(), 1)
    return latest()
  }

  await t.test('On-demand parser list keeps folded source and matches next and previous targets', async () => {
    const text = ['function a() {', '  const x = ;', '}', 'function b() {', '  const y = ;', '}'].join('\r\n')
    const items = await open('folded.js', text, 2)
    assert.deepEqual(items, [
      { line: 2, column: 13, offset: 27, excerpt: 'const x = ;', point: 10 },
      { line: 5, column: 13, offset: 58, excerpt: 'const y = ;', point: 10 },
    ])
    assert.deepEqual(await page.evaluate(() => [foldCount(), view.state.selection.main.head, sourceState(), changes]),
      [2, 0, [text, 0, 0], []])
    await page.evaluate(() => lock(true))
    await previous()
    assert.equal(await page.evaluate(() => view.state.selection.main.head), items[1].offset)
    await run()
    assert.equal(await page.evaluate(() => view.state.selection.main.head), items[0].offset)
    assert.equal(await count(), 1)
  })

  await t.test('Unsaved CRLF edits publish fresh UTF-16 parser locations, recover and stop when disabled', async () => {
    const first = 'const x = "🌿"; const y = ; let z = ;'
    const issues = [26, 36].map(offset => ({ offset, column: offset + 1, line: 1, excerpt: first, point: offset }))
    assert.deepEqual(await open('edit.ts', first + '\r\n'), issues)
    await page.evaluate(() => view.dispatch({ changes: [26, 36].map(from => ({ from, insert: '1' })) }))
    assert.deepEqual(await latest(), [])
    assert.equal(await page.evaluate(() => changes.at(-1)), 'const x = "🌿"; const y = 1; let z = 1;\r\n')
    await run('undo')
    assert.deepEqual(await latest(), issues)
    await toggle(false)
    const before = await count()
    await run('redo')
    assert.equal(await count(), before)
    await toggle(true)
    assert.deepEqual(await latest(), [])
    assert.equal(await count(), before + 1)
  })

  await t.test('Parser list collapses coincident recovery positions and preserves zero-width EOF', async () => {
    for (const [path, text, line, column, offset, excerpt] of [
      ['a.ts', 'let a = (\r\n', 2, 1, 10, ''],
      ['a.py', 'def f(', 1, 7, 6, 'def f('],
      ['a.rs', 'fn f() {', 1, 9, 8, 'fn f() {'],
    ]) {
      assert.deepEqual(await open(path, text), [{ line, column, offset, excerpt, point: excerpt.length }])
    }
  })

  await t.test('Parser excerpts stay bounded near the error and incomplete lists never look clean', async () => {
    const text = '/*' + '🌱'.repeat(130) + '\u202e\u2028*/ const bad = ;'
    const items = await open('excerpt.js', text)
    assert.equal(items.length, 1)
    assert.equal(items[0].offset, text.length - 1)
    assert.ok(items[0].excerpt.length <= 160)
    assert.equal(items[0].excerpt.slice(items[0].point), ';')
    assert.doesNotMatch(items[0].excerpt, /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u)
    assert.match(items[0].excerpt, /const bad = ;$/)
    assert.deepEqual(await open('empty.ts', ''), [])
    assert.equal(await open('plain.txt', 'hello'), null)
    assert.equal(await open('many.ts', 'let x = ;\n'.repeat(520)), null)
    assert.equal(await open('large.js', ' '.repeat(256001)), null)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'ok()' } }))
    assert.deepEqual(await latest(), [])
  })
}
