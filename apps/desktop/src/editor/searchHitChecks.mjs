import assert from 'node:assert/strict'

export async function searchHitChecks(t, page, { mount, click, selection, key, sample }) {
  let id = 0
  const hit = (line, column, query, requestId = ++id, wholeWord) =>
    page.evaluate(request => window.jump(undefined, false, undefined, undefined, request), { line, column, query, requestId, wholeWord })
  const run = action => page.evaluate(command => window.jump(undefined, false, command), { action, requestId: ++id })
  const results = () => page.evaluate(() => searchResults)
  const selected = () => page.evaluate(() => {
    const { from, to } = view.state.selection.main
    const row = view.state.doc.lineAt(from)
    return [row.number, from - row.from + 1, view.state.sliceDoc(from, to), view.hasFocus]
  })

  await t.test('file hits use UTF-16 columns, tabs, mixed line endings and exact request IDs', async () => {
    const query = '🌿.e\u0301[0]'
    await mount('a\r\nb\rc\n\t🌙 ' + query + ' ' + query, 'hit.txt', 930)
    await hit(4, 5, query)
    assert.deepEqual(await selected(), [4, 5, query, true])
    assert.deepEqual(await results(), [[id, null]])
    await key('ArrowLeft')
    await hit(4, 5, query, id)
    assert.deepEqual(await selected(), [4, 5, '', true])
    assert.equal((await results()).length, 1)
    await hit(4, 5, query)
    assert.deepEqual(await selected(), [4, 5, query, true])
    await hit(4, 5, query)
    assert.equal((await results()).length, 3)
    await run('back')
    assert.deepEqual(await selected(), [4, 5, '', true])
    await run('forward')
    assert.deepEqual(await selected(), [4, 5, query, true])
    assert.deepEqual(await page.evaluate(() => changes), [])
  })

  await t.test('whole-word file hits check only adjacent Unicode code points and retain exact disk spelling', async () => {
    const neighbors = ['é', '𐐀', '\u0301', 'Ⅷ', '𝟡', '_', '‿', '$', '\u200C', '\u200D']
    const rows = neighbors.flatMap(char => [char + 'Key', 'Key' + char])
    await mount([...rows, 'x🌿Key🌿y', 'Key', 'x.[a]y', '𝒜'].join('\r\n'), 'words.txt', 935)
    const before = await selection()
    for (const [i, row] of rows.entries()) await hit(i + 1, row.indexOf('Key') + 1, 'Key', ++id, true)
    await hit(rows.length + 1, 4, 'key', ++id, true)
    await hit(rows.length + 3, 2, '.[a]', ++id, true)
    const rejected = await results()
    assert.equal(rejected.length, rows.length + 2)
    assert.ok(rejected.every(([, error]) => error?.includes('no longer matches')))
    assert.deepEqual(await selection(), before)
    for (const [line, column, query] of [[rows.length + 1, 4, 'Key'], [rows.length + 2, 1, 'Key'],
      [rows.length + 4, 1, '𝒜']]) {
      await hit(line, column, query, ++id, true)
      assert.deepEqual((await results()).at(-1), [id, null])
      assert.deepEqual(await selected(), [line, column, query, true])
    }
    await hit(1, 2, 'Key', ++id, false)
    assert.deepEqual(await selected(), [1, 2, 'Key', true])
    await hit(2, 1, 'Key')
    assert.deepEqual(await selected(), [2, 1, 'Key', true])
  })

  await t.test('dirty whole-word neighbors reject a folded hit without revealing it or recording a jump', async () => {
    const source = 'function a() {\r\n  return "🌿Key.";\r\n}\r\nfunction b() { return 2 }'
    await mount(source, 'dirty.ts', 936, false, 4)
    await page.evaluate(() => {
      const from = view.state.doc.line(2).from + 10
      view.dispatch({ changes: [{ from, to: from + 2, insert: '𐐀' }, { from: from + 5, to: from + 6, insert: '$' }] })
    })
    await run('summary')
    const before = await selection()
    await hit(2, 13, 'Key', ++id, true)
    assert.match((await results()).at(-1)[1], /no longer matches/)
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await page.evaluate(() => [foldCount(), locations.at(-1), changes]),
      [2, { canBack: false, canForward: false }, [source.replace('🌿Key.', '𐐀Key$')]])
    await run('source')
    await run('undo')
    await run('summary')
    await hit(2, 13, 'Key', ++id, true)
    assert.deepEqual(await selected(), [2, 13, 'Key', true])
    assert.deepEqual(await page.evaluate(() => [foldCount(), changes.at(-1)]), [1, source])
  })

  await t.test('file hits on mount leave outline, scroll into view and accept exactly 128 UTF-8 bytes', async () => {
    const query = '🌿'.repeat(32)
    const source = 'void 0;\r\n'.repeat(350) + 'const target = "' + query + '"'
    const request = { line: 351, column: 17, query, requestId: ++id }
    const style = await page.addStyleTag({ content: '.glimpse-editor { height: 280px }' })
    try {
      await mount(source, 'opened.ts', 933, false, 1, false, false, undefined, request)
      await page.waitForFunction(() => {
        const coords = view.coordsAtPos(view.state.selection.main.from)
        const viewport = view.scrollDOM.getBoundingClientRect()
        return coords && coords.top >= viewport.top && coords.bottom <= viewport.bottom
      })
      assert.deepEqual(await selected(), [351, 17, query, true])
      assert.deepEqual(await results(), [[id, null]])
      await run('back')
      assert.deepEqual(await selected(), [1, 1, '', true])
      await run('forward')
      assert.deepEqual(await selected(), [351, 17, query, true])
      assert.deepEqual(await page.evaluate(() => changes), [])
    } finally {
      await style.evaluate(node => node.remove())
    }
  })

  await t.test('file hits crossing entire folded bodies reveal the selected text only', async () => {
    await mount('function a() { return 1 }\nfunction b() { return 2 }', 'inline-hit.ts', 934, false, 2)
    assert.equal(await page.evaluate(() => foldCount()), 2)
    await hit(1, 14, '{ return 1 }')
    assert.deepEqual(await selected(), [1, 14, '{ return 1 }', true])
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
    assert.deepEqual(await page.evaluate(() => changes), [])
  })

  await t.test('file hits reveal nested folds from outline, retain sibling folds and leave undo intact', async () => {
    const source = 'function outer() {\n  function inner() {\n    return 1\n  }\n}\n' + sample
    await mount(source, 'nested-hit.ts', 931)
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: 'x' } }))
    const fold = () => key(process.platform === 'darwin' ? 'Meta+Alt+[' : 'Control+Shift+[')
    await page.evaluate(() => { view.focus(); select([[view.state.doc.line(2).from, view.state.doc.line(2).from]]) })
    await fold()
    await page.evaluate(() => select([[0, 0]]))
    await fold()
    assert.equal(await page.evaluate(() => foldCount()), 3)
    await click('Symbol outline')
    await hit(3, 5, 'return 1')
    assert.deepEqual(await selected(), [3, 5, 'return 1', true])
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '4')
    await run('back')
    assert.deepEqual(await selected(), [1, 1, '', true])
    await run('forward')
    assert.deepEqual(await selected(), [3, 5, 'return 1', true])
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => changes), [source + 'x', source])
  })

  await t.test('stale, malformed or oversized file hits leave outline, folds and history untouched', async () => {
    await mount(sample, 'stale-hit.ts', 932, false, 2)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: 'x' } }))
    await click('Symbol outline')
    const before = await selection()
    const invalid = [[1, 1, 'export'], [1, 2, 'Export'], [1, 0, 'x'], [1, 1.5, 'x'], [0, 1, 'x'],
      [200, 1, 'x'], [1, 200, 'x'], [1, 1, ''], [1, 1, 'x\n'], [1, 1, '🌙'.repeat(33)]]
    for (const args of invalid) await hit(...args)
    const rejected = await results()
    assert.equal(rejected.length, invalid.length)
    assert.ok(rejected.every(([, error]) => error))
    assert.match(rejected[0][1], /no longer matches/)
    assert.match(rejected.at(-1)[1], /128/)
    assert.deepEqual(await selection(), before)
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '1')
    assert.deepEqual(await page.evaluate(() => [foldCount(), changes, locations.at(-1)]),
      [1, ['x' + sample], { canBack: false, canForward: false }])
    await hit(1, 2, 'export')
    assert.deepEqual(await selected(), [1, 2, 'export', true])
  })
}
